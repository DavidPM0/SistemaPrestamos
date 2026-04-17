import { useEffect, useState, type KeyboardEvent } from 'react';
import { NavLink, useNavigate, Outlet, useLocation } from 'react-router-dom';
import { LayoutDashboard, Users, Briefcase, CreditCard, BarChart3, LogOut, Search, Bell, ChevronDown, Settings } from 'lucide-react';
import { authStore } from '../services/auth';
import { api } from '../services/api';
import { AdminOnboardingTour } from './AdminOnboardingTour';
import type { Loan, Payment } from '../types';

type NotificationItem = {
  id: string;
  title: string;
  detail: string;
  route: string;
};

export const Layout = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchQuery, setSearchQuery] = useState('');
  const [user, setUser] = useState(authStore.getUser());
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const role = user?.role || 'ADMIN';

  useEffect(() => {
    const hydrateUser = async () => {
      if (user) return;
      try {
        const profile = await api.me();
        authStore.setUser(profile);
        setUser(profile);
      } catch {
        authStore.clear();
        navigate('/login');
      }
    };
    hydrateUser();
  }, [navigate, user]);

  useEffect(() => {
    setShowNotifications(false);
    setShowProfileMenu(false);
  }, [location.pathname]);

  const loadNotifications = async () => {
    setNotificationsLoading(true);
    try {
      const [daily, loans, payments] = await Promise.all([
        api.getDailyCollection(),
        api.getLoans(),
        api.getPayments(),
      ]);

      const items: NotificationItem[] = [];

      if (daily.overdue?.length > 0) {
        items.push({
          id: 'overdue',
          title: `${daily.overdue.length} préstamo(s) vencido(s)`,
          detail: 'Requieren gestión de cobranza inmediata.',
          route: '/payments',
        });
      }

      const renewableCount = (loans as Loan[]).filter((loan) => loan.isRenewable).length;
      if (renewableCount > 0) {
        items.push({
          id: 'renewable',
          title: `${renewableCount} préstamo(s) renovables`,
          detail: 'Clientes próximos a renovar.',
          route: '/loans',
        });
      }

      const recentPayments = (payments as Payment[]).slice(0, 3);
      recentPayments.forEach((payment) => {
        items.push({
          id: `payment-${payment.id}`,
          title: `Pago registrado: $${payment.amount.toLocaleString()}`,
          detail: `Préstamo #${payment.loanId}`,
          route: '/payments',
        });
      });

      setNotifications(items);
    } catch {
      setNotifications([
        {
          id: 'error-load',
          title: 'No se pudieron cargar notificaciones',
          detail: 'Intenta nuevamente más tarde.',
          route: '/',
        },
      ]);
    } finally {
      setNotificationsLoading(false);
    }
  };

  const handleToggleNotifications = async () => {
    const opening = !showNotifications;
    setShowNotifications(opening);
    setShowProfileMenu(false);

    if (opening && notifications.length === 0) {
      await loadNotifications();
    }
  };

  const handleGlobalSearch = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') return;
    const text = searchQuery.trim().toLowerCase();
    if (!text) return;

    if (text.includes('cliente')) {
      navigate('/clients');
      return;
    }
    if (text.includes('prestamo') || text.includes('préstamo') || text.includes('loan')) {
      navigate('/loans');
      return;
    }
    if (text.includes('pago') || text.includes('cobro')) {
      navigate('/payments');
      return;
    }
    if (text.includes('config')) {
      navigate('/settings');
      return;
    }
    if (text.includes('reporte') || text.includes('report')) {
      navigate('/reports');
      return;
    }

    // Default: move users to dashboard context.
    navigate('/');
  };

  const userInitials = user?.name
    ? user.name
        .split(' ')
        .map((part) => part[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : 'US';

  const handleLogout = () => {
    authStore.clear();
    setUser(null);
    navigate('/login');
  };

  const navItems = [
    { name: 'Dashboard', path: '/', icon: LayoutDashboard },
    { name: 'Clientes', path: '/clients', icon: Users },
    { name: 'Préstamos', path: '/loans', icon: Briefcase },
    { name: 'Pagos', path: '/payments', icon: CreditCard },
    { name: 'Reportes', path: '/reports', icon: BarChart3 },
  ];

  const filteredNavItems = navItems.filter((item) => {
    if (role === 'INVERSIONISTA') {
      return item.path !== '/clients';
    }
    return true;
  });

  return (
    <div className="flex h-screen bg-linear-to-br from-gray-50 via-slate-50 to-accent-50/40">
      {/* ─── Sidebar ─── */}
      <aside className="hidden md:flex w-60 bg-white/90 backdrop-blur-sm border-r border-gray-200/80 flex-col">
        {/* Logo */}
        <div className="h-16 flex items-center px-6 border-b border-gray-200">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 bg-linear-to-br from-slate-900 to-slate-700 rounded-lg flex items-center justify-center shadow-sm">
              <span className="text-white font-bold text-sm">F</span>
            </div>
            <span className="font-bold text-gray-900 text-lg tracking-tight">FinanzApp</span>
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {filteredNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === '/'}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-200 ${
                    isActive
                      ? 'bg-gray-100 text-gray-900'
                      : 'text-gray-500 hover:bg-gray-50 hover:text-gray-700'
                  }`
                }
              >
                <Icon size={18} strokeWidth={isActive(item) ? 2.5 : 2} />
                  <span>{item.name}</span>
              </NavLink>
            );

            function isActive(item: typeof navItems[0]) {
              if (item.path === '/') return location.pathname === '/';
              return location.pathname.startsWith(item.path);
            }
          })}
        </nav>

        {/* Bottom */}
        <div className="px-3 py-4 border-t border-gray-200 space-y-1">
          <button
            onClick={() => navigate('/settings')}
            className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-gray-500 hover:bg-gray-50 hover:text-gray-700 transition-all w-full cursor-pointer"
          >
            <Settings size={18} />
            <span>Configuración</span>
          </button>
          <button
            onClick={handleLogout}
            className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-gray-500 hover:bg-red-50 hover:text-red-600 transition-all w-full cursor-pointer"
          >
            <LogOut size={18} />
            <span>Cerrar Sesión</span>
          </button>
        </div>
      </aside>

      {/* ─── Main Content ─── */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top Bar */}
        <header className="h-16 bg-white/85 backdrop-blur-sm border-b border-gray-200/80 flex items-center justify-between px-6 shrink-0">
          {/* Search */}
          <div className="relative w-80">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Buscar... (Enter para ir)"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={handleGlobalSearch}
              className="w-full h-9 pl-9 pr-4 bg-gray-50/90 border border-gray-200 rounded-lg text-sm text-gray-700 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-accent-600 focus:border-transparent transition-shadow"
            />
          </div>

          {/* Right side */}
          <div className="flex items-center gap-4 relative">
            <button
              onClick={handleToggleNotifications}
              className="relative p-2 text-gray-500 hover:bg-gray-100 rounded-lg transition-colors"
            >
              <Bell size={18} />
              {notifications.length > 0 && <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-red-500 rounded-full"></span>}
            </button>

            {showNotifications && (
              <div className="absolute right-0 top-12 w-80 bg-white/95 backdrop-blur-sm border border-gray-200 rounded-xl shadow-lg p-3 z-30">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-sm font-semibold text-gray-900">Notificaciones</p>
                  <button onClick={loadNotifications} className="text-xs text-gray-500 hover:text-gray-700">Actualizar</button>
                </div>
                {notificationsLoading && <p className="text-xs text-gray-500 py-2">Cargando...</p>}
                {!notificationsLoading && notifications.length === 0 && (
                  <p className="text-xs text-gray-500 py-2">Sin novedades por ahora.</p>
                )}
                <div className="max-h-72 overflow-auto space-y-1">
                  {notifications.map((item) => (
                    <button
                      key={item.id}
                      onClick={() => {
                        setShowNotifications(false);
                        navigate(item.route);
                      }}
                      className="w-full text-left p-2 rounded-lg hover:bg-gray-50 transition-colors"
                    >
                      <p className="text-sm text-gray-800 font-medium">{item.title}</p>
                      <p className="text-xs text-gray-500 mt-0.5">{item.detail}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="h-6 w-px bg-gray-200"></div>
            <button
              onClick={() => {
                setShowProfileMenu((prev) => !prev);
                setShowNotifications(false);
              }}
              className="flex items-center gap-2.5 hover:bg-gray-50 rounded-lg px-2 py-1.5 transition-colors"
            >
              <div className="w-8 h-8 bg-gray-200 rounded-full flex items-center justify-center">
                <span className="text-gray-600 font-semibold text-xs">{userInitials}</span>
              </div>
              <span className="text-sm font-medium text-gray-700">{user?.name || 'Usuario'}</span>
              <ChevronDown size={14} className="text-gray-400" />
            </button>

            {showProfileMenu && (
              <div className="absolute right-0 top-12 w-52 bg-white/95 backdrop-blur-sm border border-gray-200 rounded-xl shadow-lg p-2 z-30">
                <button
                  onClick={() => {
                    setShowProfileMenu(false);
                    navigate('/settings');
                  }}
                  className="w-full text-left px-3 py-2 rounded-lg text-sm text-gray-700 hover:bg-gray-50"
                >
                  Mi perfil y ajustes
                </button>
                <button
                  onClick={handleLogout}
                  className="w-full text-left px-3 py-2 rounded-lg text-sm text-red-600 hover:bg-red-50 cursor-pointer"
                >
                  Cerrar sesión
                </button>
              </div>
            )}
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 overflow-auto p-4 md:p-6 pb-20 md:pb-6">
          <Outlet />
        </main>

        <nav className="md:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 px-2 py-2 grid grid-cols-5 gap-1 z-20">
          {filteredNavItems.slice(0, 5).map((item) => {
            const Icon = item.icon;
            const active = item.path === '/' ? location.pathname === '/' : location.pathname.startsWith(item.path);
            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === '/'}
                className={`flex flex-col items-center justify-center py-1.5 rounded-lg ${active ? 'text-gray-900 bg-gray-100' : 'text-gray-500'}`}
              >
                <Icon size={17} />
                <span className="text-[11px] mt-0.5">{item.name}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>

      <AdminOnboardingTour role={user?.role} />
    </div>
  );
};
