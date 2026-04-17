export type UserRole = 'ADMIN' | 'COBRADOR' | 'INVERSIONISTA';

export type SessionUser = {
  id: number;
  email: string;
  name: string;
  role: UserRole;
};

const USER_KEY = 'sessionUser';

export const authStore = {
  getUser: (): SessionUser | null => {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  },
  setUser: (user: SessionUser) => {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  },
  clear: () => {
    localStorage.removeItem('token');
    localStorage.removeItem(USER_KEY);
  },
};
