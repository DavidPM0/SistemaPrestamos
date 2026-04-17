const prisma = require('../prisma');

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const automationStatus = {
  isRunning: false,
  lastStartedAt: null,
  lastFinishedAt: null,
  lastSuccessfulAt: null,
  lastTrigger: null,
  lastProcessedCount: 0,
  runsCount: 0,
  lastError: null,
};

function toStartOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function monthDiff(startDate, endDate) {
  const start = toStartOfDay(startDate);
  const end = toStartOfDay(endDate);
  if (end <= start) return 0;

  let months = (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth());
  if (end.getDate() >= start.getDate()) {
    months += 1;
  }
  return Math.max(months, 0);
}

function daysUntil(date) {
  const target = toStartOfDay(date);
  const today = toStartOfDay(new Date());
  return Math.floor((target.getTime() - today.getTime()) / MS_PER_DAY);
}

function getLoanFinancialSnapshot(loan) {
  const paidAmount = (loan.payments || []).reduce((acc, payment) => acc + payment.amount, 0);
  const baseTotal = loan.amount * (1 + (loan.interestRate || 0) / 100);
  const overdueMonths = loan.dueDate < new Date() ? monthDiff(loan.dueDate, new Date()) : 0;
  const lateFee = loan.amount * 0.1 * overdueMonths;
  const totalDue = baseTotal + lateFee;
  const currentBalance = Math.max(totalDue - paidAmount, 0);
  const isPaidOff = currentBalance <= 0.001;
  const isOverdue = !isPaidOff && loan.dueDate < new Date();
  const renewableWindowDays = daysUntil(loan.dueDate);
  const isRenewable = !isPaidOff && renewableWindowDays >= 0 && renewableWindowDays <= 7;

  return {
    paidAmount,
    baseTotal,
    overdueMonths,
    lateFee,
    totalDue,
    currentBalance,
    isPaidOff,
    isOverdue,
    isRenewable,
  };
}

function enrichLoan(loan) {
  const financials = getLoanFinancialSnapshot(loan);
  return {
    ...loan,
    ...financials,
  };
}

function getLoanAutomationStatus() {
  return {
    ...automationStatus,
    status: automationStatus.isRunning ? 'RUNNING' : 'IDLE',
  };
}

async function runLoanAutomation(trigger = 'manual') {
  const startedAt = new Date();
  automationStatus.isRunning = true;
  automationStatus.lastStartedAt = startedAt;
  automationStatus.lastTrigger = trigger;
  automationStatus.lastError = null;

  try {
    const loans = await prisma.loan.findMany({
      where: {
        status: {
          in: ['ACTIVO', 'VENCIDO', 'RENOVADO'],
        },
      },
      include: {
        payments: true,
      },
    });

    for (const loan of loans) {
      const snapshot = getLoanFinancialSnapshot(loan);

      let nextStatus = loan.status;
      if (snapshot.isPaidOff) {
        nextStatus = 'LIQUIDADO';
      } else if (snapshot.isOverdue) {
        nextStatus = 'VENCIDO';
      } else if (loan.status !== 'RENOVADO') {
        nextStatus = 'ACTIVO';
      }

      await prisma.loan.update({
        where: { id: loan.id },
        data: {
          status: nextStatus,
          lateMonthsApplied: snapshot.overdueMonths,
          isRenewable: snapshot.isRenewable,
        },
      });
    }

    const finishedAt = new Date();
    automationStatus.isRunning = false;
    automationStatus.lastFinishedAt = finishedAt;
    automationStatus.lastSuccessfulAt = finishedAt;
    automationStatus.lastProcessedCount = loans.length;
    automationStatus.runsCount += 1;

    return loans.length;
  } catch (error) {
    automationStatus.isRunning = false;
    automationStatus.lastFinishedAt = new Date();
    automationStatus.lastError = error.message;
    automationStatus.runsCount += 1;
    throw error;
  }
}

module.exports = {
  enrichLoan,
  getLoanFinancialSnapshot,
  runLoanAutomation,
  getLoanAutomationStatus,
};
