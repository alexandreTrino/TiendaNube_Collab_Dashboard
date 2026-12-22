import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, KeyRound, Plus, UserCheck, UserX } from 'lucide-react';
import { get, patch, post } from '../../api/client';
import type { AdminBrand, AdminUser } from '../../api/types';
import { Button, Card, ErrorBox, Field, PageTitle, Spinner, inputCls } from '../../components/ui';
import { dateTime } from '../../lib/format';

export default function Users() {
  const qc = useQueryClient();
  const users = useQuery({ queryKey: ['admin-users'], queryFn: () => get<AdminUser[]>('/admin/users') });
  const brands = useQuery({ queryKey: ['admin-brands'], queryFn: () => get<AdminBrand[]>('/admin/brands') });
  const [form, setForm] = useState<{ email: string; name: string; role: 'brand' | 'admin'; brandId: string } | null>(null);
  const [secret, setSecret] = useState<{ email: string; password: string } | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const reload = () => qc.invalidateQueries({ queryKey: ['admin-users'] });

  const create = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    try {
      const r = await post<{ user: AdminUser; temporaryPassword?: string }>('/admin/users', { email: form.email, name: form.name, role: form.role, brandId: form.role === 'brand' ? Number(form.brandId) : null });
      if (r.temporaryPassword) setSecret({ email: r.user.email, password: r.temporaryPassword });
      setForm(null); setError(''); reload();
    } catch (err: any) { setError(err.message); }
  };
  const reset = async (u: AdminUser) => {
    const r = await post<{ temporaryPassword: string }>(`/admin/users/${u.id}/reset-password`);
    setSecret({ email: u.email, password: r.temporaryPassword }); reload();
  };
  const toggle = async (u: AdminUser) => { await patch(`/admin/users/${u.id}`, { active: !u.active }); reload(); };
  const copy = async () => {
    if (!secret) return;
    try { await navigator.clipboard.writeText(`Usuario: ${secret.email}\nContraseña temporal: ${secret.password}`); setCopied(true); } catch { setCopied(false); }
  };

  if (users.error) return <ErrorBox error={users.error} />;
  return (
    <div className="space-y-5">
      <PageTitle title="Usuarios">Accesos de los dueños de marca y del equipo Paradise. Cada usuario de marca solo ve su propia marca.</PageTitle>
      {secret && (
        <Card title="Contraseña temporal generada" subtitle="Se muestra una sola vez. Compártela por un canal privado; al entrar podrá cambiarla en Perfil.">
          <div className="flex flex-wrap items-center gap-3">
            <code className="rounded-lg bg-surface-2 px-3 py-2 text-[15px]">{secret.email} · {secret.password}</code>
            <Button variant="ghost" onClick={copy}><Copy size={15} /> {copied ? 'Copiado' : 'Copiar'}</Button>
            <Button variant="ghost" onClick={() => { setSecret(null); setCopied(false); }}>Listo</Button>
          </div>
        </Card>
      )}
      <Card title="Usuarios" action={<Button onClick={() => setForm({ email: '', name: '', role: 'brand', brandId: String(brands.data?.[0]?.id ?? '') })}><Plus size={16} /> Nuevo usuario</Button>}>
        {!users.data ? <Spinner /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-[14px]">
              <thead><tr className="border-b border-line text-left text-[12px] text-muted">
                <th className="py-2 pr-3 font-medium">Nombre</th><th className="py-2 pr-3 font-medium">Rol</th><th className="py-2 pr-3 font-medium">Marca</th>
                <th className="py-2 pr-3 font-medium">Último acceso</th><th className="py-2 pr-3 font-medium">Estado</th><th className="py-2" />
              </tr></thead>
              <tbody>
                {users.data.map((u) => (
                  <tr key={u.id} className="border-b border-line last:border-0">
                    <td className="py-2.5 pr-3"><span className="block font-medium">{u.name}</span><span className="text-[12px] text-muted">{u.email}</span></td>
                    <td className="py-2.5 pr-3">{u.role === 'admin' ? 'Admin Paradise' : 'Marca'}</td>
                    <td className="py-2.5 pr-3">{u.brandName ?? brands.data?.find((b) => b.id === u.brandId)?.name ?? '—'}</td>
                    <td className="py-2.5 pr-3 text-muted">{u.lastLoginAt ? dateTime(u.lastLoginAt) : 'Nunca'}</td>
                    <td className="py-2.5 pr-3">{u.active ? 'Activo' : 'Desactivado'}{u.mustChangePassword && <span className="block text-[12px] text-muted">Contraseña temporal</span>}</td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      <Button variant="ghost" onClick={() => reset(u)} title="Restablecer contraseña" aria-label={`Restablecer contraseña de ${u.name}`}><KeyRound size={15} /></Button>{' '}
                      <Button variant="ghost" onClick={() => toggle(u)} title={u.active ? 'Desactivar' : 'Activar'} aria-label={u.active ? `Desactivar a ${u.name}` : `Activar a ${u.name}`}>{u.active ? <UserX size={15} /> : <UserCheck size={15} />}</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {form && (
        <Card title="Nuevo usuario" subtitle="Se genera una contraseña temporal">
          <form onSubmit={create} className="grid gap-3 sm:grid-cols-2">
            <Field label="Nombre"><input id="u-name" className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></Field>
            <Field label="Email"><input id="u-email" type="email" className={inputCls} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></Field>
            <Field label="Rol">
              <select id="u-role" className={inputCls} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as 'brand' | 'admin' })}>
                <option value="brand">Dueño / equipo de marca</option><option value="admin">Admin Paradise (ve todas las marcas)</option>
              </select>
            </Field>
            {form.role === 'brand' && (
              <Field label="Marca">
                <select id="u-brand" className={inputCls} value={form.brandId} onChange={(e) => setForm({ ...form, brandId: e.target.value })} required>
                  {(brands.data ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              </Field>
            )}
            {error && <p className="text-[14px] text-down sm:col-span-2" role="alert">{error}</p>}
            <div className="flex gap-2 sm:col-span-2"><Button type="submit">Crear usuario</Button><Button type="button" variant="ghost" onClick={() => setForm(null)}>Cancelar</Button></div>
          </form>
        </Card>
      )}
    </div>
  );
}
