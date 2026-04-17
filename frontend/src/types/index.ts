export interface User {
  id: number;
  name: string;
  email: string;
  role: 'ADMIN' | 'COBRADOR' | 'INVERSIONISTA';
  _count?: {
    payments: number;
    assignedClients: number;
    investorLoans: number;
  };
}

export interface Guarantor {
  id?: number;
  name: string;
  phone?: string;
  address?: string;
  relation?: string;
}

export interface Client {
  id: number;
  name: string;
  phone?: string;
  address?: string;
  reference?: string;
  references?: string[];
  assignedToId?: number;
  assignedTo?: User;
  guarantors?: Guarantor[];
}

export interface Loan {
  id: number;
  amount: number;
  interestRate: number;
  startDate: string;
  dueDate: string;
  status: 'ACTIVO' | 'VENCIDO' | 'LIQUIDADO' | 'RENOVADO';
  clientId: number;
  client?: Client;
  investorId?: number;
  investor?: User;
  renewedFromId?: number | null;
  renewedFrom?: Loan | null;
  renewedTo?: Loan | null;
  currentBalance?: number;
  isRenewable?: boolean;
}

export interface Payment {
  id: number;
  amount: number;
  date: string;
  loanId: number;
  loan?: Loan;
  userId: number;
  user?: User;
  createdAt: string;
}

export interface ReportsOverview {
  filters: {
    userId: number | null;
    dateFrom: string | null;
    dateTo: string | null;
    referenceDate: string;
  };
  operational: {
    todayCount: number;
    overdueCount: number;
    upcomingCount: number;
    renewableCount: number;
    totalPending: number;
    weeklyCollection: Loan[];
  };
  financial: {
    totalActivePrincipal: number;
    totalOutstanding: number;
    totalCollectedInPeriod: number;
    paymentsCountInPeriod: number;
    byStatus: Array<{
      status: string;
      count: number;
    }>;
  };
  breakdowns: {
    byInvestor: Array<{
      label: string;
      count: number;
      amount: number;
    }>;
    byCollector: Array<{
      label: string;
      count: number;
      amount: number;
    }>;
  };
}
