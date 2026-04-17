const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
import type { Client, Loan, Payment, ReportsOverview } from '../types';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination: PaginationMeta;
  summary?: {
    totalAmount?: number;
  };
}

type ListParams = {
  page?: number;
  limit?: number;
  q?: string;
  paginate?: boolean;
  role?: string;
  status?: string;
  assignedToId?: number;
  clientId?: number;
  investorId?: number;
  loanId?: number;
  userId?: number;
  dateFrom?: string;
  dateTo?: string;
  dueFrom?: string;
  dueTo?: string;
  date?: string;
  referenceDate?: string;
};

const buildQueryString = (params?: ListParams) => {
  if (!params) return '';
  const query = new URLSearchParams();

  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return;
    query.set(key, String(value));
  });

  const output = query.toString();
  return output ? `?${output}` : '';
};

const getAuthHeaders = () => {
  const token = localStorage.getItem('token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };
};

export const api = {
  // Auth
  login: async (credentials: Record<string, string>) => {
    const res = await fetch(`${BASE_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials)
    });
    if (!res.ok) {
      let message = 'Credenciales inválidas. Verifica tu email y contraseña.';
      try {
        const errorData = await res.json();
        if (typeof errorData?.message === 'string' && errorData.message.trim()) {
          message = errorData.message;
        }
      } catch {
        // Keep fallback message when backend does not return JSON.
      }
      throw new Error(message);
    }
    return res.json();
  },
  me: async () => {
    const res = await fetch(`${BASE_URL}/auth/me`, { headers: getAuthHeaders() });
    if (!res.ok) throw new Error('Error fetching profile');
    return res.json();
  },
  updateMe: async (data: { name?: string; email?: string; password?: string }) => {
    const res = await fetch(`${BASE_URL}/auth/me`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error('Error updating profile');
    return res.json();
  },
  getUsers: async (roleOrParams?: string | ListParams) => {
    const params: ListParams = typeof roleOrParams === 'string'
      ? { role: roleOrParams }
      : (roleOrParams || {});
    const suffix = buildQueryString(params);
    const res = await fetch(`${BASE_URL}/auth/users${suffix}`, { headers: getAuthHeaders() });
    if (!res.ok) throw new Error('Error fetching users');
    return res.json();
  },
  createUser: async (data: { name: string; email: string; password: string; role: string }) => {
    const res = await fetch(`${BASE_URL}/auth/users`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error('Error creating user');
    return res.json();
  },
  updateUser: async (id: number, data: { name?: string; email?: string; password?: string; role?: string }) => {
    const res = await fetch(`${BASE_URL}/auth/users/${id}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error('Error updating user');
    return res.json();
  },
  deleteUser: async (id: number) => {
    const res = await fetch(`${BASE_URL}/auth/users/${id}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    if (!res.ok) throw new Error('Error deleting user');
    return res.json();
  },

  // Clients
  getClients: async (params?: ListParams) => {
    const suffix = buildQueryString(params);
    const res = await fetch(`${BASE_URL}/clients${suffix}`, { headers: getAuthHeaders() });
    if (!res.ok) throw new Error('Error fetching clients');
    return res.json();
  },
  createClient: async (data: Partial<Client>) => {
    const res = await fetch(`${BASE_URL}/clients`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error('Error creating client');
    return res.json();
  },
  updateClient: async (id: number, data: Partial<Client>) => {
    const res = await fetch(`${BASE_URL}/clients/${id}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error('Error updating client');
    return res.json();
  },
  deleteClient: async (id: number) => {
    const res = await fetch(`${BASE_URL}/clients/${id}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    if (!res.ok) throw new Error('Error deleting client');
    return res.json();
  },

  // Loans
  getLoans: async (params?: ListParams) => {
    const suffix = buildQueryString(params);
    const res = await fetch(`${BASE_URL}/loans${suffix}`, { headers: getAuthHeaders() });
    if (!res.ok) throw new Error('Error fetching loans');
    return res.json();
  },
  createLoan: async (data: Partial<Loan>) => {
    const res = await fetch(`${BASE_URL}/loans`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error('Error creating loan');
    return res.json();
  },
  updateLoan: async (id: number, data: Partial<Loan>) => {
    const res = await fetch(`${BASE_URL}/loans/${id}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error('Error updating loan');
    return res.json();
  },
  deleteLoan: async (id: number) => {
    const res = await fetch(`${BASE_URL}/loans/${id}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    if (!res.ok) throw new Error('Error deleting loan');
    return res.json();
  },
  getDailyCollection: async (params?: ListParams) => {
    const suffix = buildQueryString(params);
    const res = await fetch(`${BASE_URL}/loans/collection/daily${suffix}`, { headers: getAuthHeaders() });
    if (!res.ok) throw new Error('Error fetching collection sheet');
    return res.json();
  },
  getAutomationStatus: async () => {
    const res = await fetch(`${BASE_URL}/loans/automation/status`, { headers: getAuthHeaders() });
    if (!res.ok) throw new Error('Error fetching automation status');
    return res.json();
  },
  updateLoanStatus: async (id: number, status: string) => {
    const res = await fetch(`${BASE_URL}/loans/${id}/status`, {
      method: 'PATCH',
      headers: getAuthHeaders(),
      body: JSON.stringify({ status })
    });
    if (!res.ok) throw new Error('Error updating loan');
    return res.json();
  },

  // Payments
  getPayments: async (params?: ListParams) => {
    const suffix = buildQueryString(params);
    const res = await fetch(`${BASE_URL}/payments${suffix}`, { headers: getAuthHeaders() });
    if (!res.ok) throw new Error('Error fetching payments');
    return res.json();
  },
  createPayment: async (data: Partial<Payment>) => {
    const res = await fetch(`${BASE_URL}/payments`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error('Error adding payment');
    return res.json();
  },
  updatePayment: async (id: number, data: Partial<Payment>) => {
    const res = await fetch(`${BASE_URL}/payments/${id}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error('Error updating payment');
    return res.json();
  },
  deletePayment: async (id: number) => {
    const res = await fetch(`${BASE_URL}/payments/${id}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    if (!res.ok) throw new Error('Error deleting payment');
    return res.json();
  },

  // Reports
  getReportsOverview: async (params?: ListParams): Promise<ReportsOverview> => {
    const suffix = buildQueryString(params);
    const res = await fetch(`${BASE_URL}/reports/overview${suffix}`, { headers: getAuthHeaders() });
    if (!res.ok) throw new Error('Error fetching reports overview');
    return res.json();
  },
};
