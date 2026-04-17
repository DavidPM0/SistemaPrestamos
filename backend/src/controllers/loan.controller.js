const prisma = require('../prisma');
const { enrichLoan, runLoanAutomation, getLoanAutomationStatus } = require('../services/loan-finance.service');
const { parsePagination, shouldPaginate, buildPaginationMeta, normalizeSearchTerm, parsePositiveInt } = require('../utils/pagination');

const toStartOfDay = (dateValue) => {
  const date = new Date(dateValue);
  date.setHours(0, 0, 0, 0);
  return date;
};

const getLoanScope = (user) => {
  if (!user || user.role === 'ADMIN') return {};
  if (user.role === 'COBRADOR') {
    return {
      client: {
        assignedToId: user.id,
      },
    };
  }
  if (user.role === 'INVERSIONISTA') {
    return {
      investorId: user.id,
    };
  }
  return { id: -1 };
};

const getLoanInclude = () => ({
  client: true,
  payments: true,
  investor: {
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
    },
  },
});

const getAutomationSyncStatus = async (req, res) => {
  try {
    const status = getLoanAutomationStatus();
    res.json({
      ...status,
      serverTime: new Date(),
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error fetching automation status' });
  }
};

const getLoanListInclude = () => ({
  client: {
    select: {
      id: true,
      name: true,
      assignedToId: true,
    },
  },
  payments: {
    select: {
      amount: true,
    },
  },
  investor: {
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
    },
  },
});

// Create Loan
const createLoan = async (req, res) => {
  try {
    if (req.user.role === 'INVERSIONISTA') {
      return res.status(403).json({ error: 'Investors have read-only access' });
    }

    const { amount, interestRate, dueDate, clientId, renewedFromId, investorId } = req.body;
    const numericClientId = parseInt(clientId);

    const data = {
      amount,
      interestRate: interestRate || 10, // default 10%
      dueDate: new Date(dueDate),
      clientId: numericClientId,
      investorId: investorId ? parseInt(investorId) : null,
    };

    if (req.user.role === 'COBRADOR') {
      const canUseClient = await prisma.client.findFirst({
        where: {
          id: numericClientId,
          assignedToId: req.user.id,
        },
      });

      if (!canUseClient) {
        return res.status(403).json({ error: 'Loan can only be created for assigned clients' });
      }
    }

    if (renewedFromId) {
      data.renewedFromId = parseInt(renewedFromId);
    }

    const loan = await prisma.loan.create({
      data,
      include: getLoanInclude()
    });

    if (renewedFromId) {
      await prisma.loan.update({
        where: { id: parseInt(renewedFromId) },
        data: { status: 'RENOVADO', isRenewable: false },
      });
    }

    await runLoanAutomation();

    res.status(201).json(enrichLoan(loan));
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error creating loan' });
  }
};

// Get All Loans
const getLoans = async (req, res) => {
  try {
    const scope = getLoanScope(req.user);
    const search = normalizeSearchTerm(req.query.q);
    const status = normalizeSearchTerm(req.query.status);
    const clientId = parsePositiveInt(req.query.clientId, 0);
    const investorId = parsePositiveInt(req.query.investorId, 0);
    const filters = [scope];

    if (status && status !== 'ALL') {
      filters.push({ status: String(status).toUpperCase() });
    }

    if (clientId > 0) {
      filters.push({ clientId });
    }

    if (investorId > 0) {
      filters.push({ investorId });
    }

    if (search) {
      const maybeLoanId = parsePositiveInt(search, 0);
      filters.push({
        OR: [
          { client: { name: { contains: search, mode: 'insensitive' } } },
          ...(maybeLoanId > 0 ? [{ id: maybeLoanId }] : []),
        ],
      });
    }

    const dueFrom = normalizeSearchTerm(req.query.dueFrom);
    const dueTo = normalizeSearchTerm(req.query.dueTo);

    if (dueFrom || dueTo) {
      const dueDateFilter = {};
      if (dueFrom) {
        const fromDate = new Date(dueFrom);
        if (!Number.isNaN(fromDate.getTime())) {
          dueDateFilter.gte = fromDate;
        }
      }
      if (dueTo) {
        const toDate = new Date(dueTo);
        if (!Number.isNaN(toDate.getTime())) {
          dueDateFilter.lte = toDate;
        }
      }

      if (Object.keys(dueDateFilter).length > 0) {
        filters.push({ dueDate: dueDateFilter });
      }
    }

    const where = filters.length > 1 ? { AND: filters } : filters[0];

    if (shouldPaginate(req.query)) {
      const { page, limit, skip, take } = parsePagination(req.query);
      const [items, total] = await prisma.$transaction([
        prisma.loan.findMany({
          where,
          include: getLoanListInclude(),
          orderBy: { createdAt: 'desc' },
          skip,
          take,
        }),
        prisma.loan.count({ where }),
      ]);

      return res.json({
        items: items.map(enrichLoan),
        pagination: buildPaginationMeta(total, page, limit),
      });
    }

    const loans = await prisma.loan.findMany({
      where,
      include: getLoanInclude(),
      orderBy: { createdAt: 'desc' },
    });
    res.json(loans.map(enrichLoan));
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error fetching loans' });
  }
};

// Get Loan by ID
const getLoanById = async (req, res) => {
  try {
    const { id } = req.params;
    const scope = getLoanScope(req.user);
    const loan = await prisma.loan.findFirst({
      where: {
        id: parseInt(id),
        ...scope,
      },
      include: {
        ...getLoanInclude(),
        renewedFrom: true,
        renewedTo: true
      }
    });

    if (!loan) {
      return res.status(404).json({ error: 'Loan not found' });
    }

    res.json(enrichLoan(loan));
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error fetching loan' });
  }
};

// Update Loan Status
const updateLoanStatus = async (req, res) => {
  try {
    if (req.user.role === 'INVERSIONISTA') {
      return res.status(403).json({ error: 'Investors have read-only access' });
    }

    const { id } = req.params;
    const { status } = req.body;
    const scope = getLoanScope(req.user);

    const loan = await prisma.loan.findFirst({
      where: {
        id: parseInt(id),
        ...scope,
      },
    });

    if (!loan) {
      return res.status(404).json({ error: 'Loan not found' });
    }

    const updatedLoan = await prisma.loan.update({
      where: { id: parseInt(id) },
      data: {
        status
      }
    });

    await runLoanAutomation();

    res.json(updatedLoan);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error updating loan status' });
  }
};

const updateLoan = async (req, res) => {
  try {
    if (req.user.role === 'INVERSIONISTA') {
      return res.status(403).json({ error: 'Investors have read-only access' });
    }

    const { id } = req.params;
    const scope = getLoanScope(req.user);

    const loan = await prisma.loan.findFirst({
      where: {
        id: parseInt(id),
        ...scope,
      },
      include: { client: true },
    });

    if (!loan) {
      return res.status(404).json({ error: 'Loan not found' });
    }

    const data = {};
    const { amount, interestRate, dueDate, clientId, investorId, status } = req.body;

    if (amount !== undefined) data.amount = Number(amount);
    if (interestRate !== undefined) data.interestRate = Number(interestRate);
    if (dueDate !== undefined) data.dueDate = new Date(dueDate);
    if (status !== undefined) data.status = status;

    if (clientId !== undefined) {
      const numericClientId = parseInt(clientId);
      if (req.user.role === 'COBRADOR') {
        const allowedClient = await prisma.client.findFirst({
          where: {
            id: numericClientId,
            assignedToId: req.user.id,
          },
        });
        if (!allowedClient) {
          return res.status(403).json({ error: 'Loan can only be assigned to your clients' });
        }
      }
      data.clientId = numericClientId;
    }

    if (investorId !== undefined) {
      data.investorId = investorId ? parseInt(investorId) : null;
    }

    if (Object.keys(data).length === 0) {
      return res.status(400).json({ error: 'No valid fields to update' });
    }

    const updated = await prisma.loan.update({
      where: { id: parseInt(id) },
      data,
      include: getLoanInclude(),
    });

    await runLoanAutomation();

    res.json(enrichLoan(updated));
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error updating loan' });
  }
};

const getDailyCollectionSheet = async (req, res) => {
  try {
    const scope = getLoanScope(req.user);
    const filters = [scope, { status: { in: ['ACTIVO', 'VENCIDO', 'RENOVADO'] } }];
    const userIdFilter = parsePositiveInt(req.query.userId, 0);
    const dateFilter = normalizeSearchTerm(req.query.date);

    if (userIdFilter > 0) {
      if (req.user.role === 'ADMIN') {
        filters.push({ client: { assignedToId: userIdFilter } });
      } else if (req.user.role === 'COBRADOR' && req.user.id !== userIdFilter) {
        return res.status(403).json({ error: 'Collectors can only query their own collection sheet' });
      }
    }

    const referenceDate = dateFilter ? new Date(dateFilter) : new Date();
    if (Number.isNaN(referenceDate.getTime())) {
      return res.status(400).json({ error: 'Invalid date filter' });
    }

    const loans = await prisma.loan.findMany({
      where: filters.length > 1 ? { AND: filters } : filters[0],
      include: getLoanInclude(),
      orderBy: { dueDate: 'asc' },
    });

    const enriched = loans.map(enrichLoan).filter((loan) => loan.currentBalance > 0);
    const today = [];
    const overdue = [];
    const upcoming = [];
    const renewable = [];

    const referenceDay = toStartOfDay(referenceDate);

    for (const loan of enriched) {
      const dueDay = toStartOfDay(loan.dueDate);
      const diffDays = Math.floor((dueDay.getTime() - referenceDay.getTime()) / (24 * 60 * 60 * 1000));
      const overdueForReference = diffDays < 0;
      const renewableForReference = diffDays >= 0 && diffDays <= 7;

      if (diffDays === 0) today.push(loan);
      if (overdueForReference) overdue.push(loan);
      if (diffDays > 0 && diffDays <= 7) upcoming.push(loan);
      if (renewableForReference) renewable.push(loan);
    }

    res.json({
      today,
      overdue,
      upcoming,
      renewable,
      totalPending: enriched.length,
      filters: {
        date: referenceDay,
        userId: userIdFilter || null,
      },
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error fetching daily collection sheet' });
  }
};

const deleteLoan = async (req, res) => {
  try {
    if (req.user.role === 'INVERSIONISTA') {
      return res.status(403).json({ error: 'Investors have read-only access' });
    }

    const loanId = parseInt(req.params.id);
    if (Number.isNaN(loanId)) {
      return res.status(400).json({ error: 'Invalid loan id' });
    }

    const scope = getLoanScope(req.user);
    const loan = await prisma.loan.findFirst({
      where: {
        id: loanId,
        ...scope,
      },
    });

    if (!loan) {
      return res.status(404).json({ error: 'Loan not found' });
    }

    await prisma.$transaction(async (tx) => {
      await tx.loan.updateMany({
        where: { renewedFromId: loanId },
        data: { renewedFromId: null },
      });

      await tx.payment.deleteMany({ where: { loanId } });
      await tx.loan.delete({ where: { id: loanId } });
    });

    await runLoanAutomation();

    res.json({ message: 'Loan deleted successfully' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error deleting loan' });
  }
};

module.exports = {
  getAutomationSyncStatus,
  createLoan,
  getLoans,
  getLoanById,
  updateLoan,
  updateLoanStatus,
  getDailyCollectionSheet,
  deleteLoan
};
