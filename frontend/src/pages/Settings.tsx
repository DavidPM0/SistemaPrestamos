import { useEffect, useState } from 'react';
import { Card } from '../components/ui/Card';
import { Button } from '../components/ui/Button';
import { Table, Th, Td, Tr } from '../components/ui/Table';
import { api } from '../services/api';
import { authStore } from '../services/auth';
import type { User } from '../types';
import { Input } from '../components/ui/Input';
import { Plus, Pencil, X, Search } from 'lucide-react';
import type { PaginatedResponse } from '../services/api';
import { markAdminOnboardingStepCompleted, startAdminOnboarding } from '../services/admin-onboarding';

const PAGE_SIZE_OPTIONS = [10, 20, 50];

const asPaginatedUsers = (payload: unknown): PaginatedResponse<User> | null => {
  if (!payload || typeof payload !== 'object') return null;
  if (!Array.isArray((payload as PaginatedResponse<User>).items)) return null;
  if (!(payload as PaginatedResponse<User>).pagination) return null;
  return payload as PaginatedResponse<User>;
};

export const Settings = () => {
  const [user, setUser] = useState<User | null>(authStore.getUser());
  const [profileForm, setProfileForm] = useState({ name: '', email: '', password: '' });
  const [users, setUsers] = useState<User[]>([]);
  const [showUserForm, setShowUserForm] = useState(false);
  const [editingUserId, setEditingUserId] = useState<number | null>(null);
  const [userForm, setUserForm] = useState({ name: '', email: '', role: 'COBRADOR', password: '' });
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [debouncedUserSearch, setDebouncedUserSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [submittingProfile, setSubmittingProfile] = useState(false);
  const [submittingUser, setSubmittingUser] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const isAdmin = user?.role === 'ADMIN';
  const [usersPage, setUsersPage] = useState(1);
  const [usersPageSize, setUsersPageSize] = useState(10);
  const [usersTotal, setUsersTotal] = useState(0);
  const [usersTotalPages, setUsersTotalPages] = useState(1);

  const hydrateProfileForm = (profile: User | null) => {
    setProfileForm({
      name: profile?.name || '',
      email: profile?.email || '',
      password: '',
    });
  };

  const loadUsers = async (nextPage = usersPage, query = debouncedUserSearch, nextPageSize = usersPageSize) => {
    if (!isAdmin) return;
    try {
      const payload = await api.getUsers({
        page: nextPage,
        limit: nextPageSize,
        q: query,
        paginate: true,
      });

      const paginated = asPaginatedUsers(payload);
      if (paginated) {
        setUsers(paginated.items);
        setUsersTotal(paginated.pagination.total);
        setUsersTotalPages(paginated.pagination.totalPages);
        if (nextPage > paginated.pagination.totalPages && paginated.pagination.totalPages > 0) {
          setUsersPage(paginated.pagination.totalPages);
        }
      } else if (Array.isArray(payload)) {
        setUsers(payload);
        setUsersTotal(payload.length);
        setUsersTotalPages(1);
      }
    } catch (loadErr) {
      console.error(loadErr);
      setError('No se pudo cargar la lista de usuarios.');
    }
  };

  useEffect(() => {
    const loadProfile = async () => {
      setLoading(true);
      setError('');
      try {
        const profile = await api.me();
        authStore.setUser(profile);
        setUser(profile);
        hydrateProfileForm(profile);
      } catch {
        setError('No se pudo cargar el perfil.');
      } finally {
        setLoading(false);
      }
    };

    loadProfile();
  }, []);

  useEffect(() => {
    loadUsers(1, '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setDebouncedUserSearch(userSearchQuery.trim());
    }, 300);

    return () => window.clearTimeout(timeoutId);
  }, [userSearchQuery]);

  useEffect(() => {
    if (!isAdmin) return;
    loadUsers(usersPage, debouncedUserSearch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usersPage, debouncedUserSearch, usersPageSize, isAdmin]);

  const updateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingProfile(true);
    setMessage('');
    setError('');

    const payload: { name?: string; email?: string; password?: string } = {};
    if (profileForm.name.trim()) payload.name = profileForm.name.trim();
    if (profileForm.email.trim()) payload.email = profileForm.email.trim();
    if (profileForm.password.trim()) payload.password = profileForm.password.trim();

    try {
      const result = await api.updateMe(payload);
      authStore.setUser(result.user);
      setUser(result.user);
      hydrateProfileForm(result.user);
      setMessage('Perfil actualizado correctamente. Los cambios ya están guardados.');
    } catch {
      setError('No fue posible actualizar la información del perfil.');
    } finally {
      setSubmittingProfile(false);
    }
  };

  const startCreateUser = () => {
    setEditingUserId(null);
    setUserForm({ name: '', email: '', role: 'COBRADOR', password: '' });
    setShowUserForm(true);
  };

  const startEditUser = (target: User) => {
    setEditingUserId(target.id);
    setUserForm({ name: target.name, email: target.email, role: target.role, password: '' });
    setShowUserForm(true);
  };

  const submitUserForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingUser(true);
    setMessage('');
    setError('');

    try {
      if (editingUserId) {
        const payload: { name?: string; email?: string; role?: string; password?: string } = {
          name: userForm.name.trim(),
          email: userForm.email.trim(),
          role: userForm.role,
        };
        if (userForm.password.trim()) payload.password = userForm.password.trim();

        await api.updateUser(editingUserId, payload);
        setMessage('Usuario actualizado correctamente.');
      } else {
        await api.createUser({
          name: userForm.name.trim(),
          email: userForm.email.trim(),
          role: userForm.role,
          password: userForm.password.trim(),
        });
        markAdminOnboardingStepCompleted('create-user');
        setMessage('Usuario creado correctamente.');
      }

      setShowUserForm(false);
      setEditingUserId(null);
      setUserForm({ name: '', email: '', role: 'COBRADOR', password: '' });
      await loadUsers(usersPage, debouncedUserSearch);
    } catch {
      setError(editingUserId ? 'No se pudo actualizar el usuario.' : 'No se pudo crear el usuario.');
    } finally {
      setSubmittingUser(false);
    }
  };

  const handleDeleteUser = async (target: User) => {
    const confirmed = window.confirm(`¿Eliminar al usuario ${target.name}? Esta acción no se puede deshacer.`);
    if (!confirmed) return;

    setMessage('');
    setError('');
    try {
      await api.deleteUser(target.id);
      setMessage('Usuario eliminado correctamente.');
      if (editingUserId === target.id) {
        setEditingUserId(null);
        setShowUserForm(false);
      }
      await loadUsers(usersPage, debouncedUserSearch);
    } catch {
      setError('No se pudo eliminar el usuario. Verifica que no tenga registros vinculados.');
    }
  };

  const clearLocalData = () => {
    setMessage('');
    setError('');
    localStorage.removeItem('dashboard-cache');
    localStorage.removeItem('ui-notifications');
    setMessage('Datos locales de la sesión limpiados.');
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-xl font-bold text-gray-900 tracking-tight">Configuración</h1>
        <p className="text-sm text-gray-500 mt-0.5">Preferencias del usuario y estado de cuenta</p>
      </div>

      {message && (
        <Card className="py-3 text-sm text-green-700 border-l-4 border-l-green-500 bg-green-50/60">{message}</Card>
      )}

      {error && (
        <Card className="py-3 text-sm text-red-700 border-l-4 border-l-red-500 bg-red-50/60">{error}</Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <h3 className="font-semibold text-gray-900 mb-4">Perfil</h3>
          <form onSubmit={updateProfile} className="space-y-3">
            <Input
              label="Nombre"
              value={profileForm.name}
              onChange={(e) => setProfileForm((prev) => ({ ...prev, name: e.target.value }))}
              required
            />
            <Input
              label="Correo"
              type="email"
              value={profileForm.email}
              onChange={(e) => setProfileForm((prev) => ({ ...prev, email: e.target.value }))}
              required
            />
            <Input
              label="Nueva contraseña (opcional)"
              type="password"
              value={profileForm.password}
              onChange={(e) => setProfileForm((prev) => ({ ...prev, password: e.target.value }))}
              placeholder="Si la dejas vacía, no cambia"
            />
            <p className="text-xs text-gray-500">Rol actual: <span className="font-semibold">{user?.role || '—'}</span></p>
            <Button type="submit" disabled={loading || submittingProfile}>
              {submittingProfile ? 'Guardando cambios...' : 'Actualizar perfil'}
            </Button>
          </form>
        </Card>

        <Card>
          <h3 className="font-semibold text-gray-900 mb-4">Mantenimiento Local</h3>
          <p className="text-sm text-gray-500 mb-4">
            Limpia datos temporales del navegador usados por la interfaz de usuario.
          </p>
          <div className="flex items-center gap-2 flex-wrap">
            <Button variant="outline" type="button" onClick={clearLocalData}>
              Limpiar datos locales
            </Button>
            {isAdmin && (
              <Button
                variant="outline"
                type="button"
                onClick={() => startAdminOnboarding({ reset: true })}
              >
                Iniciar tour guiado
              </Button>
            )}
          </div>
        </Card>
      </div>

      {isAdmin && (
        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-gray-900">Gestión de Usuarios</h3>
              <p className="text-sm text-gray-500">{usersTotal} usuarios registrados</p>
            </div>
            <Button type="button" onClick={startCreateUser} data-onboarding-id="create-user">
              <Plus size={14} />
              Nuevo usuario
            </Button>
          </div>

          <div className="relative w-full max-w-sm">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              placeholder="Buscar por nombre, correo o rol..."
              value={userSearchQuery}
              onChange={(e) => {
                setUserSearchQuery(e.target.value);
                setUsersPage(1);
              }}
              className="w-full h-9 pl-9 pr-4 bg-white border border-gray-200 rounded-lg text-sm text-gray-700 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent transition-shadow"
            />
          </div>

          {showUserForm && (
            <Card className="animate-slide-down border-l-4 border-l-gray-900">
              <div className="flex items-center justify-between mb-3">
                <p className="font-semibold text-sm text-gray-900">
                  {editingUserId ? `Editando usuario #${editingUserId}` : 'Crear usuario'}
                </p>
                <button
                  type="button"
                  onClick={() => setShowUserForm(false)}
                  className="p-1 rounded hover:bg-gray-100 cursor-pointer"
                >
                  <X size={14} />
                </button>
              </div>
              <form onSubmit={submitUserForm} className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Input
                  label="Nombre"
                  value={userForm.name}
                  onChange={(e) => setUserForm((prev) => ({ ...prev, name: e.target.value }))}
                  required
                />
                <Input
                  label="Correo"
                  type="email"
                  value={userForm.email}
                  onChange={(e) => setUserForm((prev) => ({ ...prev, email: e.target.value }))}
                  required
                />
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-gray-700">Rol</label>
                  <select
                    className="w-full h-10 px-3 bg-white border border-gray-300 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent transition-shadow"
                    value={userForm.role}
                    onChange={(e) => setUserForm((prev) => ({ ...prev, role: e.target.value }))}
                  >
                    <option value="ADMIN">ADMIN</option>
                    <option value="COBRADOR">COBRADOR</option>
                    <option value="INVERSIONISTA">INVERSIONISTA</option>
                  </select>
                </div>
                <Input
                  label={editingUserId ? 'Nueva contraseña (opcional)' : 'Contraseña'}
                  type="password"
                  value={userForm.password}
                  onChange={(e) => setUserForm((prev) => ({ ...prev, password: e.target.value }))}
                  required={!editingUserId}
                />
                <div className="md:col-span-2 flex justify-end gap-2 pt-1">
                  <Button type="button" variant="outline" onClick={() => setShowUserForm(false)}>Cancelar</Button>
                  <Button type="submit" disabled={submittingUser}>{submittingUser ? 'Guardando...' : (editingUserId ? 'Guardar cambios' : 'Crear usuario')}</Button>
                </div>
              </form>
            </Card>
          )}

          <Table>
            <thead>
              <tr>
                <Th>ID</Th>
                <Th>Usuario</Th>
                <Th>Correo</Th>
                <Th>Rol</Th>
                <Th>Vínculos</Th>
                <Th>Acciones</Th>
              </tr>
            </thead>
            <tbody>
              {users.map((row) => (
                <Tr key={row.id}>
                  <Td className="text-gray-400 font-mono text-xs">#{row.id}</Td>
                  <Td className="font-medium text-gray-900">{row.name}</Td>
                  <Td className="text-gray-600">{row.email}</Td>
                  <Td className="text-gray-600">{row.role}</Td>
                  <Td className="text-gray-500 text-xs">
                    pagos: {row._count?.payments ?? 0} · clientes: {row._count?.assignedClients ?? 0} · inversiones: {row._count?.investorLoans ?? 0}
                  </Td>
                  <Td>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => startEditUser(row)}
                        className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-50 cursor-pointer"
                      >
                        <Pencil size={12} /> Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteUser(row)}
                        className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        Eliminar
                      </button>
                    </div>
                  </Td>
                </Tr>
              ))}
              {users.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center text-gray-400 text-sm">
                    {userSearchQuery ? 'No se encontraron usuarios' : 'No hay usuarios cargados'}
                  </td>
                </tr>
              )}
            </tbody>
          </Table>

          <div className="flex items-center justify-between gap-3 flex-wrap">
            <p className="text-xs text-gray-500">Mostrando {users.length} de {usersTotal} usuarios</p>
            <div className="flex items-center gap-2 flex-wrap">
              <label className="text-xs text-gray-500">Filas:</label>
              <select
                value={usersPageSize}
                onChange={(e) => {
                  setUsersPageSize(parseInt(e.target.value, 10));
                  setUsersPage(1);
                }}
                className="h-8 px-2 bg-white border border-gray-300 rounded-lg text-xs text-gray-700 focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
              >
                {PAGE_SIZE_OPTIONS.map((size) => (
                  <option key={size} value={size}>{size}</option>
                ))}
              </select>
              <button
                type="button"
                disabled={usersPage <= 1}
                onClick={() => setUsersPage((prev) => Math.max(1, prev - 1))}
                className="text-xs px-3 py-1.5 rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Anterior
              </button>
              <span className="text-xs text-gray-500">Página {usersPage} de {usersTotalPages}</span>
              <button
                type="button"
                disabled={usersPage >= usersTotalPages}
                onClick={() => setUsersPage((prev) => Math.min(usersTotalPages, prev + 1))}
                className="text-xs px-3 py-1.5 rounded-lg border border-gray-300 text-gray-600 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Siguiente
              </button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
};
