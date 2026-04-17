import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card } from '../components/ui/Card';
import { Users, Briefcase, TrendingUp, AlertTriangle, CreditCard } from 'lucide-react';
import { api } from '../services/api';
import type { Loan, Payment } from '../types';

type AutomationStatus = {
  isRunning: boolean;
  status: 'RUNNING' | 'IDLE';
  lastStartedAt: string | null;
  lastFinishedAt: string | null;
  lastSuccessfulAt: string | null;
  lastTrigger: string | null;
  lastProcessedCount: number;
  runsCount: number;
  lastError: string | null;
  serverTime: string;
};

const getRelativeTime = (isoDate: string | null) => {
  if (!isoDate) return 'Sin ejecuciones registradas';

  const diffMs = Date.now() - new Date(isoDate).getTime();
  if (diffMs < 0) return 'Hace unos segundos';

  const minutes = Math.floor(diffMs / (60 * 1000));
  if (minutes < 1) return 'Hace menos de 1 minuto';
  if (minutes < 60) return `Hace ${minutes} minuto(s)`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Hace ${hours} hora(s)`;

  const days = Math.floor(hours / 24);
  return `Hace ${days} día(s)`;
};

export const Dashboard = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [automationStatus, setAutomationStatus] = useState<AutomationStatus | null>(null);
  const [stats, setStats] = useState({
    clients: 0,
    totalLoans: 0,
    activeLoans: 0,
    activeValue: 0,
    totalPaid: 0,
    overdueLoans: 0,
    loans: [] as Loan[],
    payments: [] as Payment[],
  });

  const fetchDashboard = async () => {
    setLoading(true);
    setError('');
    try {
      const [clientsResult, loansResult, paymentsResult] = await Promise.allSettled([
        api.getClients(),
        api.getLoans(),
        api.getPayments(),
      ]);

      try {
        const sync = await api.getAutomationStatus();
        setAutomationStatus(sync);
      } catch (syncError) {
        console.error(syncError);
      }

      const clients = clientsResult.status === 'fulfilled' ? clientsResult.value : [];
      const loans = loansResult.status === 'fulfilled' ? loansResult.value : [];
      const payments = paymentsResult.status === 'fulfilled' ? paymentsResult.value : [];

      if (clientsResult.status === 'rejected' && loansResult.status === 'rejected' && paymentsResult.status === 'rejected') {
        setError('No se pudo conectar al backend. Verifica que esté ejecutándose y vuelve a intentar.');
      } else if (clientsResult.status === 'rejected' || loansResult.status === 'rejected' || paymentsResult.status === 'rejected') {
        setError('Algunos datos no se pudieron cargar. Mostrando información parcial.');
      }

      const active = loans.filter((l: Loan) => l.status === 'ACTIVO');
      const overdue = loans.filter((l: Loan) => l.status === 'VENCIDO');
      const totalPaid = payments.reduce((acc: number, p: Payment) => acc + p.amount, 0);
      const activeValue = active.reduce((acc: number, l: Loan) => acc + l.amount, 0);

      setStats({
        clients: clients.length,
        totalLoans: loans.length,
        activeLoans: active.length,
        activeValue,
        totalPaid,
        overdueLoans: overdue.length,
        loans,
        payments,
      });
    } catch (fetchError) {
      console.error(fetchError);
      setError('Ocurrió un error al cargar el dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
  }, []);

  const statCards = [
    {
      title: 'Clientes Activos',
      value: stats.clients.toString().padStart(2, '0'),
      icon: Users,
      trend: '+12%',
      trendUp: true,
    },
    {
      title: 'Capital Activo',
      value: `$${stats.activeValue.toLocaleString()}`,
      icon: TrendingUp,
      trend: '+8%',
      trendUp: true,
    },
    {
      title: 'Total Recaudado',
      value: `$${stats.totalPaid.toLocaleString()}`,
      icon: Briefcase,
      trend: '+23%',
      trendUp: true,
    },
    {
      title: 'Préstamos Vencidos',
      value: stats.overdueLoans.toString().padStart(2, '0'),
      icon: AlertTriangle,
      trend: stats.overdueLoans > 0 ? 'Atención' : 'Sin alertas',
      trendUp: stats.overdueLoans === 0,
    },
  ];

  // Build recent loan cards (like "Current Contracts" in the reference)
  const recentLoans = stats.loans
    .filter((l: Loan) => l.status === 'ACTIVO')
    .slice(0, 3);

  // Calculate payment progress for a loan
  const getLoanProgress = (loan: Loan) => {
    const totalWithInterest = loan.amount * (1 + loan.interestRate / 100);
    const paidAmount = stats.payments
      .filter((p: Payment) => p.loanId === loan.id)
      .reduce((acc: number, p: Payment) => acc + p.amount, 0);
    return Math.min(Math.round((paidAmount / totalWithInterest) * 100), 100);
  };

  // Recent payments for the activity feed
  const recentPayments = stats.payments.slice(-5).reverse();

  const monthLabels = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const monthlyCollection = monthLabels.map((label, monthIndex) => {
    const total = stats.payments
      .filter((payment: Payment) => {
        const paymentDate = new Date(payment.date || payment.createdAt);
        return paymentDate.getMonth() === monthIndex;
      })
      .reduce((acc: number, payment: Payment) => acc + payment.amount, 0);

    return { label, total };
  });

  const maxCollection = Math.max(...monthlyCollection.map((item) => item.total), 1);

  return (
    <div className="space-y-6 animate-fade-in">
      {error && (
        <Card className="border-l-4 border-l-amber-500 bg-amber-50/60">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-amber-800">{error}</p>
            <button onClick={fetchDashboard} className="text-xs font-medium text-amber-900 hover:underline">
              Reintentar
            </button>
          </div>
        </Card>
      )}

      {loading && (
        <Card className="text-sm text-gray-500">Cargando dashboard...</Card>
      )}

      {automationStatus && (
        <Card className="border-l-4 border-l-accent-500 bg-accent-50/50">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-semibold text-gray-900">Estado de sincronización</p>
              <p className="text-xs text-gray-600 mt-0.5">
                Ultima actualización: {getRelativeTime(automationStatus.lastSuccessfulAt)}
                {' '}· Trigger: {automationStatus.lastTrigger || 'desconocido'}
              </p>
            </div>
            <div className="text-xs text-gray-600">
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full ${automationStatus.isRunning ? 'bg-blue-100 text-blue-700' : 'bg-green-100 text-green-700'}`}>
                <span className={`w-1.5 h-1.5 rounded-full ${automationStatus.isRunning ? 'bg-blue-500' : 'bg-green-500'}`}></span>
                {automationStatus.isRunning ? 'Sincronizando...' : 'Sincronizado'}
              </span>
              <p className="mt-1 text-[11px] text-gray-500">Prestamos procesados en ultima corrida: {automationStatus.lastProcessedCount}</p>
            </div>
          </div>
          {automationStatus.lastError && (
            <p className="text-xs text-red-600 mt-2">Ultimo error de sincronizacion: {automationStatus.lastError}</p>
          )}
        </Card>
      )}

      {/* ─── Stat Cards ─── */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map((card, i) => {
          const Icon = card.icon;
          return (
            <Card key={i} className="flex items-center gap-4 hover:shadow-sm transition-shadow">
              <div className="w-12 h-12 bg-gray-100 rounded-xl flex items-center justify-center shrink-0">
                <Icon size={22} className="text-gray-600" />
              </div>
              <div className="min-w-0">
                <p className="text-2xl font-bold text-gray-900 tracking-tight">{card.value}</p>
                <p className="text-xs text-gray-500 mt-0.5">{card.title}</p>
              </div>
            </Card>
          );
        })}
      </div>

      {/* ─── Active Loans (like Current Contracts) ─── */}
      <div>
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Préstamos Activos</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {recentLoans.length > 0 ? recentLoans.map((loan: Loan) => {
            const progress = getLoanProgress(loan);
            const paidAmount = stats.payments
              .filter((p: Payment) => p.loanId === loan.id)
              .reduce((acc: number, p: Payment) => acc + p.amount, 0);
            return (
              <Card key={loan.id} className="hover:shadow-sm transition-shadow">
                <div className="flex items-start gap-3 mb-4">
                  <div className="w-10 h-10 bg-gray-100 rounded-lg flex items-center justify-center shrink-0">
                    <Briefcase size={18} className="text-gray-500" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-900 text-sm truncate">{loan.client?.name}</p>
                    <p className="text-xs text-gray-400 mt-0.5">Préstamo #{loan.id}</p>
                  </div>
                </div>
                <div className="flex justify-between text-xs text-gray-500 mb-1.5">
                  <span>Vence el</span>
                  <span>{new Date(loan.dueDate).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                </div>
                <div className="flex justify-between text-xs mb-2">
                  <span className="text-gray-500">Progreso</span>
                  <span className="font-semibold text-gray-900">{progress}%</span>
                </div>
                <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gray-900 rounded-full transition-all duration-500"
                    style={{ width: `${progress}%` }}
                  ></div>
                </div>
                <div className="flex justify-between text-xs mt-2">
                  <span className="text-gray-400">Pagado: ${paidAmount.toLocaleString()}</span>
                  <span className="text-gray-400">Total: ${loan.amount.toLocaleString()}</span>
                </div>
              </Card>
            );
          }) : (
            <Card className="col-span-3 text-center text-gray-400 py-8">
              No hay préstamos activos
            </Card>
          )}
        </div>
      </div>

      {/* ─── Bottom Section: Chart Area + Activity Feed ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Chart placeholder */}
        <Card className="lg:col-span-2">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h3 className="font-semibold text-gray-900">Resumen de Recaudación</h3>
              <p className="text-sm text-gray-400 mt-0.5">
                <span className="text-2xl font-bold text-gray-900">${stats.totalPaid.toLocaleString()}</span>
                {' '}total recaudado
              </p>
            </div>
          </div>
          <div className="h-48 flex items-end gap-1">
            {monthlyCollection.map((item) => {
              const height = item.total === 0 ? 4 : Math.max((item.total / maxCollection) * 100, 8);
              return (
                <div key={item.label} className="flex-1 h-full flex flex-col items-center justify-end gap-1">
                  <div
                    className="w-full bg-accent-200 hover:bg-accent-300 rounded-t transition-colors relative group"
                    style={{ height: `${height}%` }}
                  >
                    <div className="absolute -top-6 left-1/2 -translate-x-1/2 bg-gray-900 text-white text-[10px] px-1.5 py-0.5 rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap">
                      ${item.total.toLocaleString()}
                    </div>
                  </div>
                  <span className="text-[10px] text-gray-400">{item.label}</span>
                </div>
              );
            })}
          </div>
        </Card>

        {/* Activity Feed */}
        <Card>
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-gray-900">Actividad Reciente</h3>
            <button
              onClick={() => navigate('/payments')}
              className="text-xs text-gray-400 hover:text-gray-600 transition-colors"
            >
              Ver todo →
            </button>
          </div>
          <div className="space-y-4">
            {recentPayments.length > 0 ? recentPayments.map((p: Payment, i: number) => (
              <div key={i} className="flex items-start gap-3">
                <div className="w-8 h-8 bg-accent-50 rounded-full flex items-center justify-center shrink-0 mt-0.5">
                  <CreditCard size={14} className="text-accent-600" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-gray-800 truncate">
                    Pago de ${p.amount.toLocaleString()}
                  </p>
                  <p className="text-xs text-gray-400 mt-0.5">
                    Préstamo #{p.loanId} · {p.user?.name || 'Cobrador'}
                  </p>
                </div>
                <span className="text-[10px] text-gray-400 whitespace-nowrap shrink-0">
                  {new Date(p.date || p.createdAt).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })}
                </span>
              </div>
            )) : (
              <p className="text-sm text-gray-400 text-center py-4">Sin actividad reciente</p>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
};
