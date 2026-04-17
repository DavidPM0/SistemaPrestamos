import { useEffect, useState } from 'react';
import { Card } from '../components/ui/Card';
import { Table, Th, Td, Tr } from '../components/ui/Table';
import { Button } from '../components/ui/Button';
import { api } from '../services/api';
import { authStore } from '../services/auth';
import type { ReportsOverview, User } from '../types';
import { markAdminOnboardingStepCompleted } from '../services/admin-onboarding';

const EMPTY_REPORTS: ReportsOverview = {
  filters: {
    userId: null,
    dateFrom: null,
    dateTo: null,
    referenceDate: new Date().toISOString(),
  },
  operational: {
    todayCount: 0,
    overdueCount: 0,
    upcomingCount: 0,
    renewableCount: 0,
    totalPending: 0,
    weeklyCollection: [],
  },
  financial: {
    totalActivePrincipal: 0,
    totalOutstanding: 0,
    totalCollectedInPeriod: 0,
    paymentsCountInPeriod: 0,
    byStatus: [],
  },
  breakdowns: {
    byInvestor: [],
    byCollector: [],
  },
};

export const Reports = () => {
  const sessionUser = authStore.getUser();
  const role = sessionUser?.role || 'ADMIN';
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reports, setReports] = useState<ReportsOverview>(EMPTY_REPORTS);
  const [collectors, setCollectors] = useState<User[]>([]);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [referenceDate, setReferenceDate] = useState('');
  const [collectorUserId, setCollectorUserId] = useState('');

  const loadCollectors = async () => {
    if (role !== 'ADMIN') return;
    try {
      const payload = await api.getUsers('COBRADOR');
      const items = Array.isArray(payload) ? payload : payload.items;
      setCollectors(items);
    } catch (loadErr) {
      console.error(loadErr);
    }
  };

  const loadReports = async () => {
    setLoading(true);
    setError('');

    try {
      const payload = await api.getReportsOverview({
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        referenceDate: referenceDate || undefined,
        userId: collectorUserId ? parseInt(collectorUserId, 10) : undefined,
      });
      setReports(payload);
      if (role === 'ADMIN') {
        markAdminOnboardingStepCompleted('review-reports');
      }
    } catch (loadErr) {
      console.error(loadErr);
      setError('No se pudieron cargar los reportes. Verifica filtros y conexión al backend.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCollectors();
    loadReports();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900 tracking-tight">Reportes</h1>
          <p className="text-sm text-gray-500 mt-0.5">Indicadores operativos y financieros</p>
        </div>
        <Button type="button" onClick={loadReports} data-onboarding-id="review-reports">
          Actualizar
        </Button>
      </div>

      {error && (
        <Card className="py-3 text-sm text-red-700 border-l-4 border-l-red-500 bg-red-50/60">{error}</Card>
      )}

      <Card>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="space-y-1">
            <label className="text-xs text-gray-500">Periodo desde</label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="h-10 w-full px-3 bg-white border border-gray-300 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-gray-500">Periodo hasta</label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="h-10 w-full px-3 bg-white border border-gray-300 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-gray-500">Fecha operativa</label>
            <input
              type="date"
              value={referenceDate}
              onChange={(e) => setReferenceDate(e.target.value)}
              className="h-10 w-full px-3 bg-white border border-gray-300 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
            />
          </div>
          {role === 'ADMIN' && (
            <div className="space-y-1">
              <label className="text-xs text-gray-500">Cobrador</label>
              <select
                value={collectorUserId}
                onChange={(e) => setCollectorUserId(e.target.value)}
                className="h-10 w-full px-3 bg-white border border-gray-300 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
              >
                <option value="">Todos</option>
                {collectors.map((collector) => (
                  <option key={collector.id} value={collector.id}>{collector.name}</option>
                ))}
              </select>
            </div>
          )}
        </div>
        <div className="mt-3 flex items-center gap-2">
          <Button type="button" onClick={loadReports}>Aplicar filtros</Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setDateFrom('');
              setDateTo('');
              setReferenceDate('');
              setCollectorUserId('');
            }}
          >
            Limpiar
          </Button>
        </div>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <p className="text-xs text-gray-500">Pendientes Totales</p>
          <p className="text-2xl font-bold text-gray-900 mt-1">{reports.operational.totalPending}</p>
        </Card>
        <Card>
          <p className="text-xs text-gray-500">Atrasados</p>
          <p className="text-2xl font-bold text-red-600 mt-1">{reports.operational.overdueCount}</p>
        </Card>
        <Card>
          <p className="text-xs text-gray-500">Capital Activo</p>
          <p className="text-2xl font-bold text-gray-900 mt-1">${reports.financial.totalActivePrincipal.toLocaleString()}</p>
        </Card>
        <Card>
          <p className="text-xs text-gray-500">Saldo Pendiente</p>
          <p className="text-2xl font-bold text-amber-600 mt-1">${reports.financial.totalOutstanding.toLocaleString()}</p>
        </Card>
      </div>

      <Card>
        <h3 className="font-semibold text-gray-900">Cobranza Semanal Operativa</h3>
        <p className="text-xs text-gray-500 mt-0.5">Préstamos con vencimiento en los próximos 7 días</p>
        <div className="mt-4">
          <Table>
            <thead>
              <tr>
                <Th>ID</Th>
                <Th>Cliente</Th>
                <Th>Vencimiento</Th>
                <Th>Saldo</Th>
                <Th>Estado</Th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-gray-400 text-sm">Cargando...</td>
                </tr>
              )}
              {!loading && reports.operational.weeklyCollection.map((loan) => (
                <Tr key={loan.id}>
                  <Td className="text-gray-400 font-mono text-xs">#{loan.id}</Td>
                  <Td className="font-medium text-gray-900">{loan.client?.name || '—'}</Td>
                  <Td className="text-gray-600">{new Date(loan.dueDate).toLocaleDateString('es-MX')}</Td>
                  <Td className="font-semibold text-gray-900">${(loan.currentBalance || 0).toLocaleString()}</Td>
                  <Td className="text-gray-500">{loan.status}</Td>
                </Tr>
              ))}
              {!loading && reports.operational.weeklyCollection.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-gray-400 text-sm">No hay préstamos en ventana semanal</td>
                </tr>
              )}
            </tbody>
          </Table>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <h3 className="font-semibold text-gray-900">Distribución por Inversionista</h3>
          <div className="mt-3 space-y-2">
            {reports.breakdowns.byInvestor.map((row) => (
              <div key={row.label} className="flex items-center justify-between rounded-lg border border-gray-200 px-3 py-2">
                <p className="text-sm text-gray-700">{row.label}</p>
                <p className="text-sm font-semibold text-gray-900">${row.amount.toLocaleString()}</p>
              </div>
            ))}
            {reports.breakdowns.byInvestor.length === 0 && <p className="text-sm text-gray-400">Sin datos disponibles</p>}
          </div>
        </Card>

        <Card>
          <h3 className="font-semibold text-gray-900">Recaudación por Cobrador</h3>
          <p className="text-xs text-gray-500 mt-0.5">Periodo filtrado: {reports.financial.paymentsCountInPeriod} pago(s)</p>
          <div className="mt-3 space-y-2">
            {reports.breakdowns.byCollector.map((row) => (
              <div key={row.label} className="flex items-center justify-between rounded-lg border border-gray-200 px-3 py-2">
                <p className="text-sm text-gray-700">{row.label}</p>
                <p className="text-sm font-semibold text-gray-900">${row.amount.toLocaleString()}</p>
              </div>
            ))}
            {reports.breakdowns.byCollector.length === 0 && <p className="text-sm text-gray-400">Sin datos disponibles</p>}
          </div>
        </Card>
      </div>
    </div>
  );
};
