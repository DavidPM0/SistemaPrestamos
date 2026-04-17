import { useEffect, useState } from 'react';
import { Card } from '../components/ui/Card';
import { Table, Th, Td, Tr } from '../components/ui/Table';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { api } from '../services/api';
import type { Loan, Payment, User } from '../types';
import { authStore } from '../services/auth';
import { Plus, X, Search, CreditCard, DollarSign, Calendar, AlertTriangle, Clock3 } from 'lucide-react';
import type { PaginatedResponse } from '../services/api';
import { markAdminOnboardingStepCompleted } from '../services/admin-onboarding';

const PAGE_SIZE_OPTIONS = [10, 20, 50];

const asPaginatedPayments = (payload: unknown): PaginatedResponse<Payment> | null => {
  if (!payload || typeof payload !== 'object') return null;
  if (!Array.isArray((payload as PaginatedResponse<Payment>).items)) return null;
  if (!(payload as PaginatedResponse<Payment>).pagination) return null;
  return payload as PaginatedResponse<Payment>;
};

export const Payments = () => {
  const sessionUser = authStore.getUser();
  const role = sessionUser?.role || 'ADMIN';
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loans, setLoans] = useState<Loan[]>([]);
  const [collectors, setCollectors] = useState<User[]>([]);
  const [collection, setCollection] = useState<{
    today: Loan[];
    overdue: Loan[];
    upcoming: Loan[];
    renewable: Loan[];
    totalPending: number;
  }>({ today: [], overdue: [], upcoming: [], renewable: [], totalPending: 0 });
  const [activeQueue, setActiveQueue] = useState<'today' | 'overdue' | 'upcoming'>('today');
  const [showForm, setShowForm] = useState(false);
  const [editingPaymentId, setEditingPaymentId] = useState<number | null>(null);
  const [form, setForm] = useState({ amount: '', loanId: '', date: '' });
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalPayments, setTotalPayments] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [totalPaid, setTotalPaid] = useState(0);
  const [collectionDate, setCollectionDate] = useState('');
  const [collectionUserId, setCollectionUserId] = useState('');

  const loadPayments = async (
    nextPage = page,
    query = debouncedSearch,
    nextPageSize = pageSize,
    nextDateFrom = dateFrom,
    nextDateTo = dateTo,
  ) => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getPayments({
        page: nextPage,
        limit: nextPageSize,
        q: query,
        dateFrom: nextDateFrom || undefined,
        dateTo: nextDateTo || undefined,
        paginate: true,
      });

      const paginated = asPaginatedPayments(data);
      if (paginated) {
        setPayments(paginated.items);
        setTotalPayments(paginated.pagination.total);
        setTotalPages(paginated.pagination.totalPages);
        setTotalPaid(
          typeof paginated.summary?.totalAmount === 'number'
            ? paginated.summary.totalAmount
            : paginated.items.reduce((acc, payment) => acc + payment.amount, 0)
        );

        if (nextPage > paginated.pagination.totalPages && paginated.pagination.totalPages > 0) {
          setPage(paginated.pagination.totalPages);
        }
      } else if (Array.isArray(data)) {
        setPayments(data);
        setTotalPayments(data.length);
        setTotalPages(1);
        setTotalPaid(data.reduce((acc, payment) => acc + payment.amount, 0));
      }
    } catch (err) {
      console.error(err);
      setError('No se pudo cargar la información de pagos/cobranza.');
    } finally {
      setLoading(false);
    }
  };

  const loadCollectors = async () => {
    if (role !== 'ADMIN') return;

    try {
      const payload = await api.getUsers('COBRADOR');
      const items = Array.isArray(payload) ? payload : payload.items;
      setCollectors(items);
    } catch (err) {
      console.error(err);
    }
  };

  const loadOperationalData = async (
    nextCollectionDate = collectionDate,
    nextCollectionUserId = collectionUserId,
  ) => {
    try {
      const dailyParams = {
        date: nextCollectionDate || undefined,
        userId: nextCollectionUserId ? parseInt(nextCollectionUserId, 10) : undefined,
      };

      const [loansResult, daily] = await Promise.all([api.getLoans(), api.getDailyCollection(dailyParams)]);
      const availableLoans = Array.isArray(loansResult) ? loansResult : loansResult.items;
      setLoans(availableLoans.filter((loan: Loan) => loan.status === 'ACTIVO' || loan.status === 'VENCIDO'));
      setCollection(daily);
    } catch (err) {
      console.error(err);
      setError('No se pudo cargar la información de pagos/cobranza.');
    }
  };

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 300);

    return () => window.clearTimeout(timeoutId);
  }, [searchQuery]);

  useEffect(() => {
    loadCollectors();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    loadOperationalData(collectionDate, collectionUserId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collectionDate, collectionUserId]);

  useEffect(() => {
    loadPayments(page, debouncedSearch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, debouncedSearch, pageSize, dateFrom, dateTo]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setSuccess('');
    const amount = parseFloat(form.amount);
    const loanId = parseInt(form.loanId);

    if (Number.isNaN(amount) || Number.isNaN(loanId) || amount <= 0) {
      setError('Ingresa un monto válido y selecciona un préstamo.');
      setSubmitting(false);
      return;
    }

    try {
      await api.createPayment({ amount, loanId, date: form.date || undefined });
      markAdminOnboardingStepCompleted('create-payment');
      setShowForm(false);
      setEditingPaymentId(null);
      setForm({ amount: '', loanId: '', date: '' });
      setSuccess('Pago registrado correctamente.');
      await loadPayments(page, debouncedSearch);
      await loadOperationalData(collectionDate, collectionUserId);
    } catch (err) {
      console.error(err);
      setError('No se pudo registrar el pago. Verifica permisos y datos.');
    } finally {
      setSubmitting(false);
    }
  };

  const startEdit = (payment: Payment) => {
    setEditingPaymentId(payment.id);
    setForm({
      amount: String(payment.amount),
      loanId: String(payment.loanId),
      date: payment.date ? new Date(payment.date).toISOString().slice(0, 10) : '',
    });
    setShowForm(true);
    setError('');
    setSuccess('');
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPaymentId) return;

    setSubmitting(true);
    setError('');
    setSuccess('');

    const amount = parseFloat(form.amount);
    const loanId = parseInt(form.loanId);

    if (Number.isNaN(amount) || Number.isNaN(loanId) || amount <= 0) {
      setError('Ingresa un monto válido y un préstamo para actualizar.');
      setSubmitting(false);
      return;
    }

    try {
      await api.updatePayment(editingPaymentId, {
        amount,
        loanId,
        date: form.date || undefined,
      });
      setSuccess('Pago actualizado correctamente.');
      setShowForm(false);
      setEditingPaymentId(null);
      setForm({ amount: '', loanId: '', date: '' });
      await loadPayments(page, debouncedSearch);
      await loadOperationalData(collectionDate, collectionUserId);
    } catch (err) {
      console.error(err);
      setError('No se pudo actualizar el pago.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (payment: Payment) => {
    const confirmed = window.confirm(`¿Seguro que deseas eliminar el pago #${payment.id}?`);
    if (!confirmed) return;

    setError('');
    setSuccess('');
    try {
      await api.deletePayment(payment.id);
      setSuccess('Pago eliminado correctamente.');

      if (editingPaymentId === payment.id) {
        setShowForm(false);
        setEditingPaymentId(null);
        setForm({ amount: '', loanId: '', date: '' });
      }

      await loadPayments(page, debouncedSearch);
      await loadOperationalData(collectionDate, collectionUserId);
    } catch (err) {
      console.error(err);
      setError('No se pudo eliminar el pago.');
    }
  };

  const queueLabels = {
    today: 'Cobrar Hoy',
    overdue: 'Atrasados',
    upcoming: 'Próximos 7 Días',
  };

  const queueData: Record<'today' | 'overdue' | 'upcoming', Loan[]> = {
    today: collection.today,
    overdue: collection.overdue,
    upcoming: collection.upcoming,
  };

  const handleQuickPay = async (loanId: number, suggestedAmount: number) => {
    setError('');
    setSuccess('');
    try {
      await api.createPayment({
        loanId,
        amount: suggestedAmount,
      });
      markAdminOnboardingStepCompleted('create-payment');
      setSuccess('Pago rápido aplicado correctamente.');
      await loadPayments(page, debouncedSearch);
      await loadOperationalData(collectionDate, collectionUserId);
    } catch (err) {
      console.error(err);
      setError('No se pudo aplicar el pago rápido.');
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900 tracking-tight">
            {role === 'COBRADOR' ? 'Hoja de Cobro Digital' : 'Registro de Pagos'}
          </h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {totalPayments} pagos registrados · Total: ${totalPaid.toLocaleString()}
          </p>
        </div>
        {role !== 'INVERSIONISTA' && (
          <Button
            data-onboarding-id="create-payment"
            onClick={() => {
              if (!showForm) {
                setEditingPaymentId(null);
                setForm({ amount: '', loanId: '', date: '' });
                setShowForm(true);
                return;
              }
              setShowForm(false);
              setEditingPaymentId(null);
              setForm({ amount: '', loanId: '', date: '' });
            }}
            size="md"
          >
            <Plus size={16} />
            Registrar Pago
          </Button>
        )}
      </div>

      {success && (
        <Card className="py-3 text-sm text-green-700 border-l-4 border-l-green-500 bg-green-50/60">{success}</Card>
      )}

      {error && (
        <Card className="py-3 text-sm text-red-700 border-l-4 border-l-red-500 bg-red-50/60">{error}</Card>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-4">
        <Card className="flex items-center gap-4">
          <div className="w-10 h-10 bg-accent-50 rounded-lg flex items-center justify-center">
            <DollarSign size={18} className="text-accent-600" />
          </div>
          <div>
            <p className="text-xl font-bold text-gray-900">${totalPaid.toLocaleString()}</p>
            <p className="text-xs text-gray-500">Total Recaudado</p>
          </div>
        </Card>
        <Card className="flex items-center gap-4">
          <div className="w-10 h-10 bg-blue-50 rounded-lg flex items-center justify-center">
            <CreditCard size={18} className="text-blue-600" />
          </div>
          <div>
            <p className="text-xl font-bold text-gray-900">{totalPayments}</p>
            <p className="text-xs text-gray-500">Pagos Realizados</p>
          </div>
        </Card>
        <Card className="flex items-center gap-4">
          <div className="w-10 h-10 bg-amber-50 rounded-lg flex items-center justify-center">
            <Calendar size={18} className="text-amber-600" />
          </div>
          <div>
            <p className="text-xl font-bold text-gray-900">
              {payments.length > 0
                ? new Date(payments[0]?.date || payments[0]?.createdAt).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })
                : '—'}
            </p>
            <p className="text-xs text-gray-500">Último Pago</p>
          </div>
        </Card>
        {role !== 'INVERSIONISTA' && (
          <Card className="flex items-center gap-4 border border-red-100">
            <div className="w-10 h-10 bg-red-50 rounded-lg flex items-center justify-center">
              <AlertTriangle size={18} className="text-red-600" />
            </div>
            <div>
              <p className="text-xl font-bold text-gray-900">{collection.overdue.length}</p>
              <p className="text-xs text-gray-500">Créditos Atrasados</p>
            </div>
          </Card>
        )}
      </div>

      {role !== 'INVERSIONISTA' && (
        <Card className="space-y-4 border-l-4 border-l-accent-500">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h3 className="font-semibold text-gray-900">Ruta Operativa de Cobranza</h3>
            <span className="text-xs text-gray-500">{collection.totalPending} cuentas pendientes</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
            <div className="space-y-1">
              <label className="text-xs text-gray-500">Fecha de ruta</label>
              <input
                type="date"
                value={collectionDate}
                onChange={(e) => setCollectionDate(e.target.value)}
                className="h-9 w-full px-3 bg-white border border-gray-200 rounded-lg text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
              />
            </div>

            {role === 'ADMIN' && (
              <div className="space-y-1">
                <label className="text-xs text-gray-500">Cobrador</label>
                <select
                  value={collectionUserId}
                  onChange={(e) => setCollectionUserId(e.target.value)}
                  className="h-9 w-full px-3 bg-white border border-gray-200 rounded-lg text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
                >
                  <option value="">Todos</option>
                  {collectors.map((collector) => (
                    <option key={collector.id} value={collector.id}>{collector.name}</option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex items-end">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setCollectionDate('');
                  setCollectionUserId('');
                }}
              >
                Limpiar filtro
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {(['today', 'overdue', 'upcoming'] as const).map((key) => (
              <button
                key={key}
                onClick={() => setActiveQueue(key)}
                className={`rounded-lg px-3 py-2 text-xs font-medium transition-colors ${activeQueue === key ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}
              >
                {queueLabels[key]}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {queueData[activeQueue].length === 0 && (
              <div className="text-sm text-gray-400 text-center py-5">No hay créditos en esta bandeja</div>
            )}

            {queueData[activeQueue].map((loan: Loan) => {
              const suggestedPayment = Math.min(loan.currentBalance || 0, Math.max(loan.amount * 0.1, 200));
              return (
                <div key={loan.id} className="p-3 rounded-xl border border-gray-200 bg-white">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-gray-900 text-sm">{loan.client?.name}</p>
                      <p className="text-xs text-gray-500 mt-0.5">
                        Préstamo #{loan.id} · Vence {new Date(loan.dueDate).toLocaleDateString('es-MX')}
                      </p>
                    </div>
                    <span className="text-xs px-2 py-1 rounded-full bg-gray-100 text-gray-600">Saldo ${(loan.currentBalance || 0).toLocaleString()}</span>
                  </div>
                  <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <Button
                      variant="outline"
                      type="button"
                      onClick={() => {
                        setForm({ amount: String(suggestedPayment), loanId: String(loan.id), date: '' });
                        setEditingPaymentId(null);
                        setShowForm(true);
                      }}
                    >
                      <Clock3 size={14} />
                      Captura Rápida
                    </Button>
                    <Button type="button" onClick={() => handleQuickPay(loan.id, suggestedPayment)}>
                      <CreditCard size={14} />
                      Cobrar ${suggestedPayment.toLocaleString()}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* New Payment Form */}
      {showForm && role !== 'INVERSIONISTA' && (
        <Card className="animate-slide-down border-l-4 border-l-accent-500">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-gray-900">{editingPaymentId ? `Editar Pago #${editingPaymentId}` : 'Registrar Nuevo Pago'}</h3>
            <button
              onClick={() => {
                setShowForm(false);
                setEditingPaymentId(null);
                setForm({ amount: '', loanId: '', date: '' });
              }}
              className="p-1 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
            >
              <X size={16} className="text-gray-400" />
            </button>
          </div>
          <form onSubmit={editingPaymentId ? handleUpdate : handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-gray-700">Abonar a Préstamo</label>
              <select
                className="w-full h-10 px-3 bg-white border border-gray-300 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent transition-shadow"
                value={form.loanId}
                onChange={(e) => setForm({...form, loanId: e.target.value})}
                required
              >
                <option value="">Selecciona el préstamo</option>
                {loans.map((l: Loan) => (
                  <option key={l.id} value={l.id}>
                    #{l.id} — {l.client?.name} (${l.amount.toLocaleString()})
                  </option>
                ))}
              </select>
            </div>
            <Input label="Monto del Pago" type="number" step="0.01" placeholder="500" required value={form.amount} onChange={(e) => setForm({...form, amount: e.target.value})} />
            <Input label="Fecha del Pago" type="date" value={form.date} onChange={(e) => setForm({...form, date: e.target.value})} />
            <div className="md:col-span-2 flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                type="button"
                onClick={() => {
                  setShowForm(false);
                  setEditingPaymentId(null);
                  setForm({ amount: '', loanId: '', date: '' });
                }}
              >
                Cancelar
              </Button>
              <Button variant="secondary" type="submit" disabled={submitting}>{submitting ? 'Guardando...' : (editingPaymentId ? 'Actualizar Pago' : 'Registrar Pago')}</Button>
            </div>
          </form>
        </Card>
      )}

      {/* Search and date filters */}
      <div className="flex items-center gap-4 flex-wrap">
        <div className="relative w-full max-w-sm">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Buscar por cliente o cobrador..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            className="w-full h-9 pl-9 pr-4 bg-white border border-gray-200 rounded-lg text-sm text-gray-700 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent transition-shadow"
          />
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs text-gray-500">Desde</label>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            className="h-9 px-3 bg-white border border-gray-200 rounded-lg text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
          />
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs text-gray-500">Hasta</label>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            className="h-9 px-3 bg-white border border-gray-200 rounded-lg text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
          />
        </div>
        {(dateFrom || dateTo) && (
          <button
            type="button"
            onClick={() => {
              setDateFrom('');
              setDateTo('');
              setPage(1);
            }}
            className="h-9 px-3 text-xs rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-50 cursor-pointer"
          >
            Limpiar fechas
          </button>
        )}
      </div>

      {/* Table */}
      <Table>
        <thead>
          <tr>
            <Th>ID</Th>
            <Th>Cliente</Th>
            <Th>Préstamo</Th>
            <Th>Monto</Th>
            <Th>Cobrador</Th>
            <Th>Fecha</Th>
            {role !== 'INVERSIONISTA' && <Th>Acciones</Th>}
          </tr>
        </thead>
        <tbody>
          {loading && (
            <tr>
              <td colSpan={role !== 'INVERSIONISTA' ? 7 : 6} className="px-6 py-8 text-center text-gray-400 text-sm">Cargando pagos...</td>
            </tr>
          )}
          {payments.map((p: Payment) => (
            <Tr key={p.id}>
              <Td className="text-gray-400 font-mono text-xs">#{p.id}</Td>
              <Td className="font-medium text-gray-900">{p.loan?.client?.name || '—'}</Td>
              <Td className="text-gray-500 text-xs font-mono">#{p.loanId}</Td>
              <Td className="font-semibold text-accent-600">${p.amount.toLocaleString()}</Td>
              <Td>
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 bg-gray-100 rounded-full flex items-center justify-center">
                    <span className="text-[10px] font-semibold text-gray-500">{p.user?.name?.charAt(0)?.toUpperCase() || '?'}</span>
                  </div>
                  <span className="text-gray-600 text-sm">{p.user?.name || '—'}</span>
                </div>
              </Td>
              <Td className="text-gray-500 text-sm">
                {new Date(p.date || p.createdAt).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })}
              </Td>
              {role !== 'INVERSIONISTA' && (
                <Td>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => startEdit(p)}
                      className="text-xs px-2.5 py-1 rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-50 cursor-pointer"
                    >
                      Editar
                    </button>
                    <button
                      onClick={() => handleDelete(p)}
                      className="text-xs px-2.5 py-1 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      Eliminar
                    </button>
                  </div>
                </Td>
              )}
            </Tr>
          ))}
          {payments.length === 0 && (
            <tr>
              <td colSpan={role !== 'INVERSIONISTA' ? 7 : 6} className="px-6 py-12 text-center text-gray-400 text-sm">
                {searchQuery ? 'No se encontraron pagos' : 'No hay pagos registrados'}
              </td>
            </tr>
          )}
        </tbody>
      </Table>

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="text-xs text-gray-500">Mostrando {payments.length} de {totalPayments} pagos</p>
        <div className="flex items-center gap-2 flex-wrap">
          <label className="text-xs text-gray-500">Filas:</label>
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(parseInt(e.target.value, 10));
              setPage(1);
            }}
            className="h-8 px-2 bg-white border border-gray-300 rounded-lg text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
          >
            {PAGE_SIZE_OPTIONS.map((size) => (
              <option key={size} value={size}>{size}</option>
            ))}
          </select>
          <button
            type="button"
            disabled={page <= 1 || loading}
            onClick={() => setPage((prev) => Math.max(1, prev - 1))}
            className="text-xs px-3 py-1.5 rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Anterior
          </button>
          <span className="text-xs text-gray-500">Página {page} de {totalPages}</span>
          <button
            type="button"
            disabled={page >= totalPages || loading}
            onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
            className="text-xs px-3 py-1.5 rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Siguiente
          </button>
        </div>
      </div>
    </div>
  );
};
