import { useEffect, useState } from 'react';
import { Card } from '../components/ui/Card';
import { Table, Th, Td, Tr } from '../components/ui/Table';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { api } from '../services/api';
import type { User, Client, Loan } from '../types';
import { authStore } from '../services/auth';
import { Plus, X, Search } from 'lucide-react';
import type { PaginatedResponse } from '../services/api';
import { markAdminOnboardingStepCompleted } from '../services/admin-onboarding';

const PAGE_SIZE_OPTIONS = [10, 20, 50];

type LoanFormState = {
  amount: string;
  interestRate: string;
  dueDate: string;
  clientId: string;
  investorId: string;
  renewedFromId: string;
};

const createInitialForm = (): LoanFormState => ({
  amount: '',
  interestRate: '10',
  dueDate: '',
  clientId: '',
  investorId: '',
  renewedFromId: '',
});

const asPaginatedLoans = (payload: unknown): PaginatedResponse<Loan> | null => {
  if (!payload || typeof payload !== 'object') return null;
  if (!Array.isArray((payload as PaginatedResponse<Loan>).items)) return null;
  if (!(payload as PaginatedResponse<Loan>).pagination) return null;
  return payload as PaginatedResponse<Loan>;
};

export const Loans = () => {
  const [loans, setLoans] = useState<Loan[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [investors, setInvestors] = useState<User[]>([]);
  const sessionUser = authStore.getUser();
  const role = sessionUser?.role || 'ADMIN';
  const [showForm, setShowForm] = useState(false);
  const [editingLoanId, setEditingLoanId] = useState<number | null>(null);
  const [form, setForm] = useState<LoanFormState>(createInitialForm());
  const [renewingLoanId, setRenewingLoanId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [dueFrom, setDueFrom] = useState('');
  const [dueTo, setDueTo] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalLoans, setTotalLoans] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const resetForm = () => setForm(createInitialForm());

  const loadLoans = async (
    nextPage = page,
    query = debouncedSearch,
    nextStatus = statusFilter,
    nextPageSize = pageSize,
    nextDueFrom = dueFrom,
    nextDueTo = dueTo,
  ) => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getLoans({
        page: nextPage,
        limit: nextPageSize,
        q: query,
        status: nextStatus,
        dueFrom: nextDueFrom || undefined,
        dueTo: nextDueTo || undefined,
        paginate: true,
      });

      const paginated = asPaginatedLoans(data);
      if (paginated) {
        setLoans(paginated.items);
        setTotalLoans(paginated.pagination.total);
        setTotalPages(paginated.pagination.totalPages);
        if (nextPage > paginated.pagination.totalPages && paginated.pagination.totalPages > 0) {
          setPage(paginated.pagination.totalPages);
        }
      } else if (Array.isArray(data)) {
        setLoans(data);
        setTotalLoans(data.length);
        setTotalPages(1);
      }
    } catch (err) {
      console.error(err);
      setError('No se pudieron cargar los préstamos.');
    } finally {
      setLoading(false);
    }
  };

  const loadReferenceData = async () => {
    try {
      const clientsResult = await api.getClients();
      const allClients = Array.isArray(clientsResult) ? clientsResult : clientsResult.items;
      setClients(allClients);

      if (role === 'ADMIN') {
        const inv = await api.getUsers('INVERSIONISTA');
        const investorList = Array.isArray(inv) ? inv : inv.items;
        setInvestors(investorList);
      }
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 300);

    return () => window.clearTimeout(timeoutId);
  }, [searchQuery]);

  useEffect(() => {
    loadReferenceData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    loadLoans(page, debouncedSearch, statusFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, debouncedSearch, statusFilter, pageSize, dueFrom, dueTo]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setSuccess('');

    const amount = parseFloat(form.amount);
    const interestRate = parseFloat(form.interestRate);
    const clientId = parseInt(form.clientId);

    if (Number.isNaN(amount) || Number.isNaN(interestRate) || Number.isNaN(clientId)) {
      setError('Completa todos los campos del préstamo correctamente.');
      setSubmitting(false);
      return;
    }

    try {
      await api.createLoan({
        ...form,
        amount,
        interestRate,
        clientId,
        investorId: form.investorId ? parseInt(form.investorId) : undefined,
        renewedFromId: form.renewedFromId ? parseInt(form.renewedFromId) : undefined,
      });
      markAdminOnboardingStepCompleted('create-loan');
      setShowForm(false);
      resetForm();
      setRenewingLoanId(null);
      setSuccess(editingLoanId ? 'Préstamo actualizado correctamente.' : (form.renewedFromId ? 'Renovación creada correctamente.' : 'Préstamo creado correctamente.'));
      await loadLoans(page, debouncedSearch, statusFilter);
    } catch (err) {
      console.error(err);
      setError('No se pudo crear el préstamo. Verifica tus permisos y datos.');
    } finally {
      setSubmitting(false);
    }
  };

  const startEdit = (loan: Loan) => {
    setEditingLoanId(loan.id);
    setForm({
      amount: String(loan.amount),
      interestRate: String(loan.interestRate),
      dueDate: loan.dueDate ? new Date(loan.dueDate).toISOString().slice(0, 10) : '',
      clientId: String(loan.clientId),
      investorId: loan.investorId ? String(loan.investorId) : '',
      renewedFromId: '',
    });
    setRenewingLoanId(null);
    setShowForm(true);
    setError('');
    setSuccess('');
  };

  const startRenewal = (loan: Loan) => {
    setEditingLoanId(null);
    setRenewingLoanId(loan.id);
    setForm({
      amount: String(loan.currentBalance || loan.amount),
      interestRate: String(loan.interestRate),
      dueDate: '',
      clientId: String(loan.clientId),
      investorId: loan.investorId ? String(loan.investorId) : '',
      renewedFromId: String(loan.id),
    });
    setShowForm(true);
    setError('');
    setSuccess('');
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLoanId) return;

    setSubmitting(true);
    setError('');
    setSuccess('');

    const amount = parseFloat(form.amount);
    const interestRate = parseFloat(form.interestRate);
    const clientId = parseInt(form.clientId);

    if (Number.isNaN(amount) || Number.isNaN(interestRate) || Number.isNaN(clientId)) {
      setError('Completa los campos correctamente para actualizar el préstamo.');
      setSubmitting(false);
      return;
    }

    try {
      await api.updateLoan(editingLoanId, {
        amount,
        interestRate,
        dueDate: form.dueDate,
        clientId,
        investorId: form.investorId ? parseInt(form.investorId) : undefined,
      });
      setSuccess('Préstamo actualizado correctamente.');
      setShowForm(false);
      setEditingLoanId(null);
      resetForm();
      setRenewingLoanId(null);
      await loadLoans(page, debouncedSearch, statusFilter);
    } catch (err) {
      console.error(err);
      setError('No se pudo actualizar el préstamo.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (loan: Loan) => {
    const confirmed = window.confirm(`¿Seguro que deseas eliminar el préstamo #${loan.id}? Se eliminarán sus pagos relacionados.`);
    if (!confirmed) return;

    setError('');
    setSuccess('');
    try {
      await api.deleteLoan(loan.id);
      setSuccess('Préstamo eliminado correctamente.');

      if (editingLoanId === loan.id) {
        setShowForm(false);
        setEditingLoanId(null);
        setRenewingLoanId(null);
        resetForm();
      }

      await loadLoans(page, debouncedSearch, statusFilter);
    } catch (err) {
      console.error(err);
      setError('No se pudo eliminar el préstamo.');
    }
  };

  const statusConfig: Record<string, { bg: string; text: string; dot: string }> = {
    ACTIVO:    { bg: 'bg-blue-50',   text: 'text-blue-700',   dot: 'bg-blue-500' },
    LIQUIDADO: { bg: 'bg-green-50',  text: 'text-green-700',  dot: 'bg-green-500' },
    VENCIDO:   { bg: 'bg-red-50',    text: 'text-red-700',    dot: 'bg-red-500' },
    RENOVADO:  { bg: 'bg-amber-50',  text: 'text-amber-700',  dot: 'bg-amber-500' },
  };

  const StatusBadge = ({ status }: { status: string }) => {
    const config = statusConfig[status] || { bg: 'bg-gray-50', text: 'text-gray-700', dot: 'bg-gray-500' };
    return (
      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${config.bg} ${config.text}`}>
        <span className={`w-1.5 h-1.5 rounded-full ${config.dot}`}></span>
        {status}
      </span>
    );
  };

  const statuses = ['ALL', 'ACTIVO', 'LIQUIDADO', 'VENCIDO', 'RENOVADO'];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900 tracking-tight">Préstamos</h1>
          <p className="text-sm text-gray-500 mt-0.5">{totalLoans} préstamos registrados</p>
        </div>
        {role !== 'INVERSIONISTA' && (
          <Button
            data-onboarding-id="create-loan"
            onClick={() => {
              if (!showForm) {
                setEditingLoanId(null);
                setRenewingLoanId(null);
                resetForm();
                setShowForm(true);
                return;
              }
              setShowForm(false);
              setEditingLoanId(null);
              setRenewingLoanId(null);
              resetForm();
            }}
            size="md"
          >
            <Plus size={16} />
            Nuevo Préstamo
          </Button>
        )}
      </div>

      {/* New Loan Form */}
      {showForm && (
        <Card className="animate-slide-down border-l-4 border-l-gray-900">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-gray-900">
              {editingLoanId
                ? `Editar Préstamo #${editingLoanId}`
                : renewingLoanId
                  ? `Renovar Préstamo #${renewingLoanId}`
                  : 'Emitir Nuevo Préstamo'}
            </h3>
            <button
              onClick={() => {
                setShowForm(false);
                setEditingLoanId(null);
                setRenewingLoanId(null);
                resetForm();
              }}
              className="p-1 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
            >
              <X size={16} className="text-gray-400" />
            </button>
          </div>
          {error && <p className="mb-3 text-sm text-red-600">{error}</p>}
          <form onSubmit={editingLoanId ? handleUpdate : handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-gray-700">Cliente</label>
              <select
                className="w-full h-10 px-3 bg-white border border-gray-300 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent transition-shadow"
                value={form.clientId}
                onChange={(e) => setForm({...form, clientId: e.target.value})}
                required
              >
                <option value="">Selecciona un cliente</option>
                {clients.map((c: Client) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <Input label="Monto" type="number" placeholder="5000" required value={form.amount} onChange={(e) => setForm({...form, amount: e.target.value})} />
            <Input label="Tasa de Interés (%)" type="number" required value={form.interestRate} onChange={(e) => setForm({...form, interestRate: e.target.value})} />
            <Input label="Fecha de Vencimiento" type="date" required value={form.dueDate} onChange={(e) => setForm({...form, dueDate: e.target.value})} />
            {renewingLoanId && (
              <div className="md:col-span-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Se creará una renovación enlazada al préstamo #{renewingLoanId}.
              </div>
            )}
            {role === 'ADMIN' && (
              <div className="space-y-1.5 md:col-span-2">
                <label className="text-sm font-medium text-gray-700">Inversionista</label>
                <select
                  className="w-full h-10 px-3 bg-white border border-gray-300 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent transition-shadow"
                  value={form.investorId}
                  onChange={(e) => setForm({ ...form, investorId: e.target.value })}
                >
                  <option value="">Sin inversionista</option>
                  {investors.map((inv: User) => <option key={inv.id} value={inv.id}>{inv.name}</option>)}
                </select>
              </div>
            )}
            <div className="md:col-span-2 flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                type="button"
                onClick={() => {
                  setShowForm(false);
                  setEditingLoanId(null);
                  setRenewingLoanId(null);
                  resetForm();
                }}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={submitting}>{submitting ? 'Guardando...' : (editingLoanId ? 'Actualizar Préstamo' : 'Emitir Préstamo')}</Button>
            </div>
          </form>
        </Card>
      )}

      {success && (
        <Card className="py-3 text-sm text-green-700 border-l-4 border-l-green-500 bg-green-50/60">{success}</Card>
      )}

      {error && !showForm && (
        <Card className="py-3 text-sm text-red-700 border-l-4 border-l-red-500 bg-red-50/60">{error}</Card>
      )}

      {/* Filters */}
      <div className="flex items-center gap-4 flex-wrap">
        <div className="relative w-full max-w-sm">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Buscar por cliente..."
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            className="w-full h-9 pl-9 pr-4 bg-white border border-gray-200 rounded-lg text-sm text-gray-700 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent transition-shadow"
          />
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs text-gray-500">Vence desde</label>
          <input
            type="date"
            value={dueFrom}
            onChange={(e) => {
              setDueFrom(e.target.value);
              setPage(1);
            }}
            className="h-9 px-3 bg-white border border-gray-200 rounded-lg text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
          />
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs text-gray-500">Vence hasta</label>
          <input
            type="date"
            value={dueTo}
            onChange={(e) => {
              setDueTo(e.target.value);
              setPage(1);
            }}
            className="h-9 px-3 bg-white border border-gray-200 rounded-lg text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
          />
        </div>
        {(dueFrom || dueTo) && (
          <button
            type="button"
            onClick={() => {
              setDueFrom('');
              setDueTo('');
              setPage(1);
            }}
            className="h-9 px-3 text-xs rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-50 cursor-pointer"
          >
            Limpiar fechas
          </button>
        )}
        <div className="flex gap-1">
          {statuses.map(s => (
            <button
              key={s}
              onClick={() => {
                setStatusFilter(s);
                setPage(1);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                statusFilter === s
                  ? 'bg-gray-900 text-white'
                  : 'bg-white border border-gray-200 text-gray-500 hover:bg-gray-50'
              }`}
            >
              {s === 'ALL' ? 'Todos' : s}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <Table>
        <thead>
          <tr>
            <Th>ID</Th>
            <Th>Cliente</Th>
            <Th>Monto</Th>
            <Th>Interés</Th>
            <Th>Vencimiento</Th>
            <Th>Estado</Th>
            <Th>Saldo</Th>
            <Th>Inversionista</Th>
            {role !== 'INVERSIONISTA' && <Th>Acciones</Th>}
          </tr>
        </thead>
        <tbody>
          {loading && (
            <tr>
              <td colSpan={role !== 'INVERSIONISTA' ? 9 : 8} className="px-6 py-8 text-center text-gray-400 text-sm">Cargando préstamos...</td>
            </tr>
          )}
          {loans.map((l: Loan) => (
            <Tr key={l.id}>
              <Td className="text-gray-400 font-mono text-xs">#{l.id}</Td>
              <Td className="font-medium text-gray-900">{l.client?.name}</Td>
              <Td className="font-semibold text-gray-900">${l.amount.toLocaleString()}</Td>
              <Td className="text-gray-600">{l.interestRate}%</Td>
              <Td className="text-gray-600">{new Date(l.dueDate).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })}</Td>
              <Td><StatusBadge status={l.status} /></Td>
              <Td className="font-semibold text-gray-900">${(l.currentBalance || 0).toLocaleString()}</Td>
              <Td className="text-gray-500">{l.investor?.name || '—'}</Td>
              {role !== 'INVERSIONISTA' && (
                <Td>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => startEdit(l)}
                      className="text-xs px-2.5 py-1 rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-50 cursor-pointer"
                    >
                      Editar
                    </button>
                    {l.isRenewable && (
                      <button
                        onClick={() => startRenewal(l)}
                        className="text-xs px-2.5 py-1 rounded-lg border border-amber-200 text-amber-700 hover:bg-amber-50 cursor-pointer"
                      >
                        Renovar
                      </button>
                    )}
                    <button
                      onClick={() => handleDelete(l)}
                      className="text-xs px-2.5 py-1 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      Eliminar
                    </button>
                  </div>
                </Td>
              )}
            </Tr>
          ))}
          {loans.length === 0 && (
            <tr>
              <td colSpan={role !== 'INVERSIONISTA' ? 9 : 8} className="px-6 py-12 text-center text-gray-400 text-sm">
                {searchQuery || statusFilter !== 'ALL' ? 'No se encontraron préstamos' : 'No hay préstamos registrados'}
              </td>
            </tr>
          )}
        </tbody>
      </Table>

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="text-xs text-gray-500">Mostrando {loans.length} de {totalLoans} préstamos</p>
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
