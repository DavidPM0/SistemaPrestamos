const prisma = require('../prisma');
const { runLoanAutomation } = require('../services/loan-finance.service');
const { parsePagination, shouldPaginate, buildPaginationMeta, normalizeSearchTerm, parsePositiveInt } = require('../utils/pagination');

const getPaymentScope = (user) => {
  if (!user || user.role === 'ADMIN') return {};
  if (user.role === 'COBRADOR') {
    return {
      OR: [
        { userId: user.id },
        {
          loan: {
            client: {
              assignedToId: user.id,
            },
          },
        },
      ],
    };
  }
  if (user.role === 'INVERSIONISTA') {
    return {
      loan: {
        investorId: user.id,
      },
    };
  }
  return { id: -1 };
};

// Add Payment
const addPayment = async (req, res) => {
  try {
    if (req.user.role === 'INVERSIONISTA') {
      return res.status(403).json({ error: 'Investors have read-only access' });
    }

    const { amount, loanId, date } = req.body;
    const userId = req.user.id; // From authMiddleware
    const numericLoanId = parseInt(loanId);

    const visibleLoan = await prisma.loan.findFirst({
      where: {
        id: numericLoanId,
        ...(req.user.role === 'ADMIN'
          ? {}
          : {
              client: {
                assignedToId: req.user.id,
              },
            }),
      },
    });

    if (!visibleLoan) {
      return res.status(404).json({ error: 'Loan not found for this operator' });
    }

    const data = {
      amount,
      loanId: numericLoanId,
      userId,
      date: date ? new Date(date) : new Date()
    };

    const payment = await prisma.payment.create({
      data,
      include: {
        loan: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true
          }
        }
      }
    });

    await runLoanAutomation();

    res.status(201).json(payment);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error recording payment' });
  }
};

// Get All Payments
const getPayments = async (req, res) => {
  try {
    const scope = getPaymentScope(req.user);
    const search = normalizeSearchTerm(req.query.q);
    const loanId = parsePositiveInt(req.query.loanId, 0);
    const userId = parsePositiveInt(req.query.userId, 0);
    const clientId = parsePositiveInt(req.query.clientId, 0);
    const filters = [scope];

    if (loanId > 0) {
      filters.push({ loanId });
    }

    if (userId > 0) {
      filters.push({ userId });
    }

    if (clientId > 0) {
      filters.push({ loan: { clientId } });
    }

    if (search) {
      const maybeLoanId = parsePositiveInt(search, 0);
      filters.push({
        OR: [
          { user: { name: { contains: search, mode: 'insensitive' } } },
          { loan: { client: { name: { contains: search, mode: 'insensitive' } } } },
          ...(maybeLoanId > 0 ? [{ loanId: maybeLoanId }] : []),
        ],
      });
    }

    const dateFrom = normalizeSearchTerm(req.query.dateFrom);
    const dateTo = normalizeSearchTerm(req.query.dateTo);
    if (dateFrom || dateTo) {
      const dateFilter = {};

      if (dateFrom) {
        const parsedFrom = new Date(dateFrom);
        if (!Number.isNaN(parsedFrom.getTime())) {
          dateFilter.gte = parsedFrom;
        }
      }

      if (dateTo) {
        const parsedTo = new Date(dateTo);
        if (!Number.isNaN(parsedTo.getTime())) {
          dateFilter.lte = parsedTo;
        }
      }

      if (Object.keys(dateFilter).length > 0) {
        filters.push({ date: dateFilter });
      }
    }

    const where = filters.length > 1 ? { AND: filters } : filters[0];
    const include = {
      loan: {
        include: {
          client: true,
          investor: {
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
            },
          },
        }
      },
      user: {
        select: {
          id: true,
          name: true,
          role: true
        }
      }
    };

    if (shouldPaginate(req.query)) {
      const { page, limit, skip, take } = parsePagination(req.query);
      const [items, total, aggregate] = await prisma.$transaction([
        prisma.payment.findMany({
          where,
          include,
          orderBy: { date: 'desc' },
          skip,
          take,
        }),
        prisma.payment.count({ where }),
        prisma.payment.aggregate({
          where,
          _sum: {
            amount: true,
          },
        }),
      ]);

      return res.json({
        items,
        pagination: buildPaginationMeta(total, page, limit),
        summary: {
          totalAmount: aggregate._sum.amount || 0,
        },
      });
    }

    const payments = await prisma.payment.findMany({
      where,
      include,
      orderBy: { date: 'desc' },
    });
    res.json(payments);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error fetching payments' });
  }
};

// Get Payment by ID
const getPaymentById = async (req, res) => {
  try {
    const { id } = req.params;
    const scope = getPaymentScope(req.user);
    const payment = await prisma.payment.findFirst({
      where: {
        id: parseInt(id),
        ...scope,
      },
      include: {
        loan: {
          include: {
            client: true,
            investor: {
              select: {
                id: true,
                name: true,
                email: true,
                role: true,
              },
            },
          },
        },
        user: {
          select: {
            id: true,
            name: true,
            role: true
          }
        }
      }
    });

    if (!payment) {
      return res.status(404).json({ error: 'Payment not found' });
    }

    res.json(payment);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error fetching payment' });
  }
};

const updatePayment = async (req, res) => {
  try {
    if (req.user.role === 'INVERSIONISTA') {
      return res.status(403).json({ error: 'Investors have read-only access' });
    }

    const { id } = req.params;
    const scope = getPaymentScope(req.user);

    const payment = await prisma.payment.findFirst({
      where: {
        id: parseInt(id),
        ...scope,
      },
      include: { loan: { include: { client: true } } },
    });

    if (!payment) {
      return res.status(404).json({ error: 'Payment not found' });
    }

    const { amount, date, loanId } = req.body;
    const data = {};

    if (amount !== undefined) data.amount = Number(amount);
    if (date !== undefined) data.date = new Date(date);

    if (loanId !== undefined) {
      const numericLoanId = parseInt(loanId);
      const targetLoan = await prisma.loan.findFirst({
        where: {
          id: numericLoanId,
          ...(req.user.role === 'ADMIN'
            ? {}
            : {
                client: {
                  assignedToId: req.user.id,
                },
              }),
        },
      });

      if (!targetLoan) {
        return res.status(404).json({ error: 'Target loan not available for this operator' });
      }

      data.loanId = numericLoanId;
    }

    if (Object.keys(data).length === 0) {
      return res.status(400).json({ error: 'No valid fields to update' });
    }

    const updated = await prisma.payment.update({
      where: { id: parseInt(id) },
      data,
      include: {
        loan: {
          include: {
            client: true,
            investor: {
              select: {
                id: true,
                name: true,
                email: true,
                role: true,
              },
            },
          },
        },
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          },
        },
      },
    });

    await runLoanAutomation();

    res.json(updated);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error updating payment' });
  }
};

const deletePayment = async (req, res) => {
  try {
    if (req.user.role === 'INVERSIONISTA') {
      return res.status(403).json({ error: 'Investors have read-only access' });
    }

    const paymentId = parseInt(req.params.id);
    if (Number.isNaN(paymentId)) {
      return res.status(400).json({ error: 'Invalid payment id' });
    }

    const scope = getPaymentScope(req.user);
    const payment = await prisma.payment.findFirst({
      where: {
        id: paymentId,
        ...scope,
      },
    });

    if (!payment) {
      return res.status(404).json({ error: 'Payment not found' });
    }

    await prisma.payment.delete({ where: { id: paymentId } });
    await runLoanAutomation();

    res.json({ message: 'Payment deleted successfully' });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error deleting payment' });
  }
};

module.exports = {
  addPayment,
  getPayments,
  getPaymentById,
  updatePayment,
  deletePayment
};
