import { useEffect, useState } from 'react';
import { Card } from '../components/ui/Card';
import { Table, Th, Td, Tr } from '../components/ui/Table';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { api } from '../services/api';
import type { User, Client, Guarantor } from '../types';
import { authStore } from '../services/auth';
import { Plus, X, Search } from 'lucide-react';
import type { PaginatedResponse } from '../services/api';
import { markAdminOnboardingStepCompleted } from '../services/admin-onboarding';

const PAGE_SIZE_OPTIONS = [10, 20, 50];
const MAX_GUARANTORS = 2;
const MAX_REFERENCES = 3;

type ClientFormState = {
  name: string;
  phone: string;
  address: string;
  references: string[];
  assignedToId: string;
  guarantors: Guarantor[];
};

const createEmptyGuarantor = (): Guarantor => ({
  name: '',
  phone: '',
  address: '',
  relation: '',
});

const createInitialForm = (): ClientFormState => ({
  name: '',
  phone: '',
  address: '',
  references: Array.from({ length: MAX_REFERENCES }, () => ''),
  assignedToId: '',
  guarantors: Array.from({ length: MAX_GUARANTORS }, () => createEmptyGuarantor()),
});

const normalizeReferences = (references: string[]) => {
  const seen = new Set<string>();

  return references
    .map((reference) => reference.trim())
    .filter((reference) => reference.length > 0)
    .filter((reference) => {
      const key = reference.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
};

const normalizeGuarantors = (guarantors: Guarantor[]) => {
  return guarantors
    .map((guarantor) => ({
      name: guarantor.name?.trim() || '',
      phone: guarantor.phone?.trim() || '',
      address: guarantor.address?.trim() || '',
      relation: guarantor.relation?.trim() || '',
    }))
    .filter((guarantor) => guarantor.name.length > 0);
};

const asPaginatedClients = (payload: unknown): PaginatedResponse<Client> | null => {
  if (!payload || typeof payload !== 'object') return null;
  if (!Array.isArray((payload as PaginatedResponse<Client>).items)) return null;
  if (!(payload as PaginatedResponse<Client>).pagination) return null;
  return payload as PaginatedResponse<Client>;
};

export const Clients = () => {
  const [clients, setClients] = useState<Client[]>([]);
  const [collectors, setCollectors] = useState<User[]>([]);
  const sessionUser = authStore.getUser();
  const role = sessionUser?.role || 'ADMIN';
  const [showForm, setShowForm] = useState(false);
  const [editingClientId, setEditingClientId] = useState<number | null>(null);
  const [form, setForm] = useState<ClientFormState>(createInitialForm());
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalClients, setTotalClients] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const resetForm = () => setForm(createInitialForm());

  const loadClients = async (nextPage = page, query = debouncedSearch, nextPageSize = pageSize) => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getClients({
        page: nextPage,
        limit: nextPageSize,
        q: query,
        paginate: true,
      });

      const paginated = asPaginatedClients(data);
      if (paginated) {
        setClients(paginated.items);
        setTotalClients(paginated.pagination.total);
        setTotalPages(paginated.pagination.totalPages);
        if (nextPage > paginated.pagination.totalPages && paginated.pagination.totalPages > 0) {
          setPage(paginated.pagination.totalPages);
        }
      } else if (Array.isArray(data)) {
        setClients(data);
        setTotalClients(data.length);
        setTotalPages(1);
      }
    } catch (err) {
      console.error(err);
      setError('No se pudieron cargar los clientes.');
    } finally {
      setLoading(false);
    }
  };

  const loadCollectors = async () => {
    if (role !== 'ADMIN') return;
    try {
      const data = await api.getUsers('COBRADOR');
      setCollectors(data);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    loadClients(1, '');
    loadCollectors();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 300);

    return () => window.clearTimeout(timeoutId);
  }, [searchQuery]);

  useEffect(() => {
    loadClients(page, debouncedSearch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, debouncedSearch, pageSize]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setSuccess('');
    const normalizedReferences = normalizeReferences(form.references);
    const payload: Partial<Client> = {
      name: form.name,
      phone: form.phone,
      address: form.address,
      reference: normalizedReferences[0],
      references: normalizedReferences,
      guarantors: normalizeGuarantors(form.guarantors),
    };
    if (role === 'ADMIN' && form.assignedToId) {
      payload.assignedToId = parseInt(form.assignedToId);
    }

    try {
      await api.createClient(payload);
      markAdminOnboardingStepCompleted('create-client');
      resetForm();
      setShowForm(false);
      setSuccess('Cliente registrado correctamente.');
      await loadClients(page, debouncedSearch);
    } catch (err) {
      console.error(err);
      setError('No se pudo guardar el cliente. Verifica los datos y tus permisos.');
    } finally {
      setSubmitting(false);
    }
  };

  const startEdit = (client: Client) => {
    const normalizedReferences = Array.from({ length: MAX_REFERENCES }, (_, index) => {
      if (client.references?.[index]) return client.references[index];
      if (index === 0 && client.reference) return client.reference;
      return '';
    });

    const normalizedGuarantors = Array.from({ length: MAX_GUARANTORS }, (_, index) => {
      const guarantor = client.guarantors?.[index];
      if (!guarantor) return createEmptyGuarantor();
      return {
        name: guarantor.name || '',
        phone: guarantor.phone || '',
        address: guarantor.address || '',
        relation: guarantor.relation || '',
      };
    });

    setEditingClientId(client.id);
    setForm({
      name: client.name || '',
      phone: client.phone || '',
      address: client.address || '',
      references: normalizedReferences,
      assignedToId: client.assignedToId ? String(client.assignedToId) : '',
      guarantors: normalizedGuarantors,
    });
    setShowForm(true);
    setError('');
    setSuccess('');
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClientId) return;

    setSubmitting(true);
    setError('');
    setSuccess('');

    const normalizedReferences = normalizeReferences(form.references);
    const payload: Partial<Client> = {
      name: form.name,
      phone: form.phone,
      address: form.address,
      reference: normalizedReferences[0],
      references: normalizedReferences,
      guarantors: normalizeGuarantors(form.guarantors),
    };
    if (role === 'ADMIN') {
      payload.assignedToId = form.assignedToId ? parseInt(form.assignedToId) : undefined;
    }

    try {
      await api.updateClient(editingClientId, payload);
      setSuccess('Cliente actualizado correctamente.');
      setShowForm(false);
      setEditingClientId(null);
      resetForm();
      await loadClients(page, debouncedSearch);
    } catch (err) {
      console.error(err);
      setError('No se pudo actualizar el cliente.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (client: Client) => {
    const confirmed = window.confirm(`¿Seguro que deseas eliminar al cliente "${client.name}"? Esta acción borrará también sus préstamos y pagos relacionados.`);
    if (!confirmed) return;

    setError('');
    setSuccess('');
    try {
      await api.deleteClient(client.id);
      setSuccess('Cliente eliminado correctamente.');

      if (editingClientId === client.id) {
        setShowForm(false);
        setEditingClientId(null);
        resetForm();
      }

      await loadClients(page, debouncedSearch);
    } catch (err) {
      console.error(err);
      setError('No se pudo eliminar el cliente.');
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900 tracking-tight">Clientes</h1>
          <p className="text-sm text-gray-500 mt-0.5">{totalClients} clientes registrados</p>
        </div>
        {role !== 'INVERSIONISTA' && (
          <Button
            data-onboarding-id="create-client"
            onClick={() => {
              if (!showForm) {
                setEditingClientId(null);
                resetForm();
                setShowForm(true);
                return;
              }

              setShowForm(false);
              setEditingClientId(null);
              resetForm();
            }}
            size="md"
          >
            <Plus size={16} />
            Nuevo Cliente
          </Button>
        )}
      </div>

      {/* New Client Form */}
      {showForm && (
        <Card className="animate-slide-down border-l-4 border-l-gray-900">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-semibold text-gray-900">{editingClientId ? `Editar Cliente #${editingClientId}` : 'Registrar Nuevo Cliente'}</h3>
            <button
              onClick={() => {
                setShowForm(false);
                setEditingClientId(null);
                resetForm();
              }}
              className="p-1 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
            >
              <X size={16} className="text-gray-400" />
            </button>
          </div>
          {error && <p className="mb-3 text-sm text-red-600">{error}</p>}
          <form onSubmit={editingClientId ? handleUpdate : handleSubmit} className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label="Nombre Completo" placeholder="Juan Pérez" value={form.name} onChange={(e) => setForm({...form, name: e.target.value})} required />
            <Input label="Teléfono" placeholder="555-1234" value={form.phone} onChange={(e) => setForm({...form, phone: e.target.value})} />
            <Input label="Dirección" placeholder="Av. Principal 123" value={form.address} onChange={(e) => setForm({...form, address: e.target.value})} />
            <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-3 gap-3">
              {form.references.map((referenceValue, index) => (
                <Input
                  key={index}
                  label={`Referencia ${index + 1}`}
                  placeholder="Cerca de la farmacia"
                  value={referenceValue}
                  onChange={(e) => {
                    const nextReferences = [...form.references];
                    nextReferences[index] = e.target.value;
                    setForm({ ...form, references: nextReferences });
                  }}
                />
              ))}
            </div>
            <div className="md:col-span-2 rounded-xl border border-gray-200 p-3 space-y-3">
              <p className="text-sm font-medium text-gray-700">Avales (1 o 2)</p>
              {form.guarantors.map((guarantor, index) => (
                <div key={index} className="grid grid-cols-1 md:grid-cols-2 gap-3 border border-gray-100 rounded-lg p-3">
                  <Input
                    label={`Aval ${index + 1} - Nombre`}
                    value={guarantor.name || ''}
                    onChange={(e) => {
                      const nextGuarantors = [...form.guarantors];
                      nextGuarantors[index] = { ...nextGuarantors[index], name: e.target.value };
                      setForm({ ...form, guarantors: nextGuarantors });
                    }}
                    placeholder="Nombre del aval"
                  />
                  <Input
                    label="Relación"
                    value={guarantor.relation || ''}
                    onChange={(e) => {
                      const nextGuarantors = [...form.guarantors];
                      nextGuarantors[index] = { ...nextGuarantors[index], relation: e.target.value };
                      setForm({ ...form, guarantors: nextGuarantors });
                    }}
                    placeholder="Hermano, tío, vecino..."
                  />
                  <Input
                    label="Teléfono del aval"
                    value={guarantor.phone || ''}
                    onChange={(e) => {
                      const nextGuarantors = [...form.guarantors];
                      nextGuarantors[index] = { ...nextGuarantors[index], phone: e.target.value };
                      setForm({ ...form, guarantors: nextGuarantors });
                    }}
                    placeholder="555-0000"
                  />
                  <Input
                    label="Dirección del aval"
                    value={guarantor.address || ''}
                    onChange={(e) => {
                      const nextGuarantors = [...form.guarantors];
                      nextGuarantors[index] = { ...nextGuarantors[index], address: e.target.value };
                      setForm({ ...form, guarantors: nextGuarantors });
                    }}
                    placeholder="Dirección"
                  />
                </div>
              ))}
            </div>
            {role === 'ADMIN' && (
              <div className="space-y-1.5 md:col-span-2">
                <label className="text-sm font-medium text-gray-700">Asignar Cobrador</label>
                <select
                  className="w-full h-10 px-3 bg-white border border-gray-300 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent transition-shadow"
                  value={form.assignedToId}
                  onChange={(e) => setForm({ ...form, assignedToId: e.target.value })}
                >
                  <option value="">Sin asignar</option>
                  {collectors.map((collector: User) => (
                    <option key={collector.id} value={collector.id}>
                      {collector.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="md:col-span-2 flex justify-end gap-2 pt-2">
              <Button
                variant="outline"
                type="button"
                onClick={() => {
                  setShowForm(false);
                  setEditingClientId(null);
                  resetForm();
                }}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={submitting}>{submitting ? 'Guardando...' : (editingClientId ? 'Actualizar Cliente' : 'Guardar Cliente')}</Button>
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

      {/* Search */}
      <div className="relative w-full max-w-sm">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input
          type="text"
          placeholder="Buscar cliente..."
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setPage(1);
          }}
          className="w-full h-9 pl-9 pr-4 bg-white border border-gray-200 rounded-lg text-sm text-gray-700 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent transition-shadow"
        />
      </div>

      {/* Table */}
      <Table>
        <thead>
          <tr>
            <Th>ID</Th>
            <Th>Cliente</Th>
            <Th>Teléfono</Th>
            <Th>Dirección</Th>
            <Th>Referencias</Th>
            <Th>Cobrador</Th>
            {role !== 'INVERSIONISTA' && <Th>Acciones</Th>}
          </tr>
        </thead>
        <tbody>
          {loading && (
            <tr>
              <td colSpan={role !== 'INVERSIONISTA' ? 7 : 6} className="px-6 py-8 text-center text-gray-400 text-sm">Cargando clientes...</td>
            </tr>
          )}
          {clients.map((c: Client) => (
            <Tr key={c.id}>
              <Td className="text-gray-400 font-mono text-xs">#{c.id}</Td>
              <Td>
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 bg-gray-100 rounded-full flex items-center justify-center shrink-0">
                    <span className="text-xs font-semibold text-gray-500">{c.name?.charAt(0)?.toUpperCase()}</span>
                  </div>
                  <span className="font-medium text-gray-900">{c.name}</span>
                </div>
              </Td>
              <Td className="text-gray-600">{c.phone || '—'}</Td>
              <Td className="text-gray-600 max-w-xs truncate">{c.address || '—'}</Td>
              <Td className="text-gray-400 text-xs">{(c.references && c.references.length > 0 ? c.references.join(' • ') : c.reference) || '—'}</Td>
              <Td className="text-gray-500 text-sm">{c.assignedTo?.name || 'Sin asignar'}</Td>
              {role !== 'INVERSIONISTA' && (
                <Td>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => startEdit(c)}
                      className="text-xs px-2.5 py-1 rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-50 cursor-pointer"
                    >
                      Editar
                    </button>
                    <button
                      onClick={() => handleDelete(c)}
                      className="text-xs px-2.5 py-1 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      Eliminar
                    </button>
                  </div>
                </Td>
              )}
            </Tr>
          ))}
          {clients.length === 0 && (
            <tr>
              <td colSpan={role !== 'INVERSIONISTA' ? 7 : 6} className="px-6 py-12 text-center text-gray-400 text-sm">
                {searchQuery ? 'No se encontraron clientes' : 'No hay clientes registrados'}
              </td>
            </tr>
          )}
        </tbody>
      </Table>

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="text-xs text-gray-500">Mostrando {clients.length} de {totalClients} clientes</p>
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
