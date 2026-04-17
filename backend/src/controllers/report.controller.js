const prisma = require('../prisma');
const { getLoanFinancialSnapshot } = require('../services/loan-finance.service');
const { normalizeSearchTerm, parsePositiveInt } = require('../utils/pagination');

const toStartOfDay = (dateValue) => {
	const date = new Date(dateValue);
	date.setHours(0, 0, 0, 0);
	return date;
};

const toEndOfDay = (dateValue) => {
	const date = new Date(dateValue);
	date.setHours(23, 59, 59, 999);
	return date;
};

const getRoleScopes = (user) => {
	if (!user || user.role === 'ADMIN') {
		return {
			loanScope: {},
			paymentScope: {},
		};
	}

	if (user.role === 'COBRADOR') {
		return {
			loanScope: {
				client: {
					assignedToId: user.id,
				},
			},
			paymentScope: {
				loan: {
					client: {
						assignedToId: user.id,
					},
				},
			},
		};
	}

	if (user.role === 'INVERSIONISTA') {
		return {
			loanScope: {
				investorId: user.id,
			},
			paymentScope: {
				loan: {
					investorId: user.id,
				},
			},
		};
	}

	return {
		loanScope: { id: -1 },
		paymentScope: { id: -1 },
	};
};

const groupBy = (items, keyResolver, valueResolver) => {
	const output = new Map();

	for (const item of items) {
		const key = keyResolver(item);
		const value = valueResolver(item);

		const existing = output.get(key);
		if (existing) {
			existing.count += 1;
			existing.amount += value;
		} else {
			output.set(key, {
				label: key,
				count: 1,
				amount: value,
			});
		}
	}

	return Array.from(output.values()).sort((a, b) => b.amount - a.amount);
};

const getOverview = async (req, res) => {
	try {
		const { loanScope, paymentScope } = getRoleScopes(req.user);
		const collectorUserId = parsePositiveInt(req.query.userId, 0);
		const dateFromRaw = normalizeSearchTerm(req.query.dateFrom);
		const dateToRaw = normalizeSearchTerm(req.query.dateTo);
		const referenceDateRaw = normalizeSearchTerm(req.query.referenceDate);

		if (collectorUserId > 0 && req.user.role !== 'ADMIN' && req.user.id !== collectorUserId) {
			return res.status(403).json({ error: 'Only admins can inspect other operators' });
		}

		const referenceDate = referenceDateRaw ? new Date(referenceDateRaw) : new Date();
		if (Number.isNaN(referenceDate.getTime())) {
			return res.status(400).json({ error: 'Invalid referenceDate filter' });
		}

		const dateFilter = {};
		if (dateFromRaw) {
			const parsedFrom = new Date(dateFromRaw);
			if (Number.isNaN(parsedFrom.getTime())) {
				return res.status(400).json({ error: 'Invalid dateFrom filter' });
			}
			dateFilter.gte = toStartOfDay(parsedFrom);
		}

		if (dateToRaw) {
			const parsedTo = new Date(dateToRaw);
			if (Number.isNaN(parsedTo.getTime())) {
				return res.status(400).json({ error: 'Invalid dateTo filter' });
			}
			dateFilter.lte = toEndOfDay(parsedTo);
		}

		const loanFilters = [loanScope, { status: { in: ['ACTIVO', 'VENCIDO', 'RENOVADO'] } }];
		const paymentFilters = [paymentScope];

		if (collectorUserId > 0) {
			loanFilters.push({ client: { assignedToId: collectorUserId } });
			paymentFilters.push({ loan: { client: { assignedToId: collectorUserId } } });
		}

		if (Object.keys(dateFilter).length > 0) {
			paymentFilters.push({ date: dateFilter });
		}

		const loanWhere = loanFilters.length > 1 ? { AND: loanFilters } : loanFilters[0];
		const paymentWhere = paymentFilters.length > 1 ? { AND: paymentFilters } : paymentFilters[0];

		const [portfolioLoans, periodPayments] = await Promise.all([
			prisma.loan.findMany({
				where: loanWhere,
				include: {
					payments: true,
					client: {
						select: {
							id: true,
							name: true,
							assignedToId: true,
							assignedTo: {
								select: {
									id: true,
									name: true,
								},
							},
						},
					},
					investor: {
						select: {
							id: true,
							name: true,
						},
					},
				},
			}),
			prisma.payment.findMany({
				where: paymentWhere,
				include: {
					user: {
						select: {
							id: true,
							name: true,
							role: true,
						},
					},
					loan: {
						select: {
							id: true,
							client: {
								select: {
									id: true,
									name: true,
								},
							},
						},
					},
				},
				orderBy: { date: 'desc' },
			}),
		]);

		const enrichedPortfolio = portfolioLoans
			.map((loan) => ({
				...loan,
				...getLoanFinancialSnapshot(loan),
			}))
			.filter((loan) => loan.currentBalance > 0);

		const referenceDay = toStartOfDay(referenceDate);
		const today = [];
		const overdue = [];
		const upcoming = [];
		const renewable = [];

		for (const loan of enrichedPortfolio) {
			const dueDay = toStartOfDay(loan.dueDate);
			const diffDays = Math.floor((dueDay.getTime() - referenceDay.getTime()) / (24 * 60 * 60 * 1000));

			if (diffDays === 0) today.push(loan);
			if (diffDays < 0) overdue.push(loan);
			if (diffDays > 0 && diffDays <= 7) upcoming.push(loan);
			if (diffDays >= 0 && diffDays <= 7) renewable.push(loan);
		}

		const totalActivePrincipal = enrichedPortfolio.reduce((acc, loan) => acc + loan.amount, 0);
		const totalOutstanding = enrichedPortfolio.reduce((acc, loan) => acc + loan.currentBalance, 0);
		const totalCollectedInPeriod = periodPayments.reduce((acc, payment) => acc + payment.amount, 0);

		const byInvestor = groupBy(
			enrichedPortfolio,
			(loan) => loan.investor?.name || 'Sin inversionista',
			(loan) => loan.currentBalance
		);

		const byCollector = groupBy(
			periodPayments,
			(payment) => payment.user?.name || 'Sin cobrador',
			(payment) => payment.amount
		);

		const byStatus = [
			{ status: 'ACTIVO', count: enrichedPortfolio.filter((loan) => loan.status === 'ACTIVO').length },
			{ status: 'VENCIDO', count: enrichedPortfolio.filter((loan) => loan.status === 'VENCIDO').length },
			{ status: 'RENOVADO', count: enrichedPortfolio.filter((loan) => loan.status === 'RENOVADO').length },
			{ status: 'LIQUIDADO', count: enrichedPortfolio.filter((loan) => loan.status === 'LIQUIDADO').length },
		];

		res.json({
			filters: {
				userId: collectorUserId || null,
				dateFrom: dateFilter.gte || null,
				dateTo: dateFilter.lte || null,
				referenceDate: referenceDay,
			},
			operational: {
				todayCount: today.length,
				overdueCount: overdue.length,
				upcomingCount: upcoming.length,
				renewableCount: renewable.length,
				totalPending: enrichedPortfolio.length,
				weeklyCollection: upcoming.slice(0, 50),
			},
			financial: {
				totalActivePrincipal,
				totalOutstanding,
				totalCollectedInPeriod,
				paymentsCountInPeriod: periodPayments.length,
				byStatus,
			},
			breakdowns: {
				byInvestor,
				byCollector,
			},
		});
	} catch (error) {
		console.error(error);
		res.status(500).json({ error: 'Error generating reports overview' });
	}
};

module.exports = {
	getOverview,
};
