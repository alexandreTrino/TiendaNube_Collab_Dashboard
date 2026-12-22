import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { patch, post } from '../api/client';
import type { BrandProfile } from '../api/types';
import { Button, Card, ErrorBox, Field, PageTitle, Spinner, inputCls } from '../components/ui';
import { dateOnly, money, num, pct } from '../lib/format';
import { useDash, useSession } from '../lib/session';

export default function Profile() {
  const { me, refresh } = useSession();
  const brand = useDash<BrandProfile>('/brand');
  const qc = useQueryClient();
  const [name, setName] = useState(me?.user.name ?? '');
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const saveName = async (e: FormEvent) => {
    e.preventDefault();
    try { await patch('/auth/me', { name }); refresh(); qc.invalidateQueries({ queryKey: ['me'] }); setMsg({ ok: true, text: 'Nombre actualizado.' }); }
    catch (err: any) { setMsg({ ok: false, text: err.message }); }
  };
  const savePw = async (e: FormEvent) => {
    e.preventDefault();
    if (pw.next !== pw.confirm) return setPwMsg({ ok: false, text: 'Las contraseñas nuevas no coinciden.' });
    try { await post('/auth/me/password', { current: pw.current, next: pw.next }); setPw({ current: '', next: '', confirm: '' }); setPwMsg({ ok: true, text: 'Contraseña actualizada.' }); }
    catch (err: any) { setPwMsg({ ok: false, text: err.message }); }
  };

  if (brand.error) return <ErrorBox error={brand.error} />;
  const b = brand.data;
  return (
    <div className="space-y-5">
      <PageTitle title="Perfil">Datos de tu marca dentro de Paradise MX y de tu cuenta.</PageTitle>
      {!b ? <Spinner /> : (
        <section className="card overflow-hidden">
          <div className="flex flex-wrap items-center gap-4 bg-brand px-5 py-6 text-brand-ink">
            <span className="grid h-16 w-16 place-items-center rounded-2xl bg-leaf font-display text-[24px] font-bold text-brand" aria-hidden>
              {b.logoUrl ? <img src={b.logoUrl} alt="" className="h-16 w-16 rounded-2xl object-cover" /> : b.name.slice(0, 2).toUpperCase()}
            </span>
            <div>
              <h2 className="font-display text-[26px] font-semibold leading-tight">{b.name}</h2>
              <p className="text-[14px] opacity-80">{b.description ?? 'Marca colaboradora de Paradise MX'}</p>
            </div>
          </div>
          <dl className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
            <div><dt className="text-[13px] text-muted">Productos en la tienda</dt><dd className="font-display text-[22px] font-semibold">{num(b.publishedProducts)} <span className="text-[14px] font-normal text-muted">publicados de {num(b.products)}</span></dd></div>
            <div><dt className="text-[13px] text-muted">En Paradise desde</dt><dd className="font-medium">{b.partnerSince ? dateOnly(b.partnerSince) : '—'}</dd></div>
            <div><dt className="text-[13px] text-muted">Primera venta</dt><dd className="font-medium">{b.firstSale ? dateOnly(b.firstSale) : 'Aún sin ventas'}</dd></div>
            <div><dt className="text-[13px] text-muted">Contacto</dt><dd className="font-medium">{b.contactName ?? '—'}<br /><span className="text-[13px] text-muted">{b.contactEmail ?? ''}</span></dd></div>
            <div><dt className="text-[13px] text-muted">Meta mensual</dt><dd className="font-medium">{b.monthlyGoal ? money(b.monthlyGoal) : 'Sin meta definida'}</dd></div>
            <div><dt className="text-[13px] text-muted">Alerta de stock bajo</dt><dd className="font-medium">≤ {b.lowStockThreshold} unidades</dd></div>
            {b.commissionRate !== null && <div><dt className="text-[13px] text-muted">Comisión Paradise</dt><dd className="font-medium">{pct(b.commissionRate, 1)} sobre venta neta</dd></div>}
          </dl>
          <p className="border-t border-line px-5 py-3 text-[13px] text-muted">¿Algún dato no es correcto? Escríbele a tu contacto en Paradise y lo actualizamos.</p>
        </section>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Tu cuenta">
          <form onSubmit={saveName} className="space-y-3">
            <Field label="Email"><input className={inputCls} value={me?.user.email ?? ''} disabled id="profile-email" /></Field>
            <Field label="Nombre"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} id="profile-name" required minLength={2} /></Field>
            <div className="flex items-center gap-3"><Button type="submit">Guardar</Button>{msg && <span className={`text-[13px] ${msg.ok ? 'text-up' : 'text-down'}`} role="status">{msg.text}</span>}</div>
          </form>
        </Card>
        <Card title="Cambiar contraseña" subtitle="Mínimo 10 caracteres, con letras y números">
          <form onSubmit={savePw} className="space-y-3">
            <Field label="Contraseña actual"><input type="password" autoComplete="current-password" className={inputCls} value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required /></Field>
            <Field label="Nueva contraseña"><input type="password" autoComplete="new-password" className={inputCls} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} required minLength={10} /></Field>
            <Field label="Repite la nueva contraseña"><input type="password" autoComplete="new-password" className={inputCls} value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} required /></Field>
            <div className="flex items-center gap-3"><Button type="submit">Actualizar contraseña</Button>{pwMsg && <span className={`text-[13px] ${pwMsg.ok ? 'text-up' : 'text-down'}`} role="status">{pwMsg.text}</span>}</div>
          </form>
        </Card>
      </div>
    </div>
  );
}
