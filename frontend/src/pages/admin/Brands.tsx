import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus } from 'lucide-react';
import { get, patch, post } from '../../api/client';
import type { AdminBrand } from '../../api/types';
import { Button, Card, ErrorBox, Field, PageTitle, Spinner, inputCls } from '../../components/ui';
import { money, num, pct } from '../../lib/format';

type Draft = { id?: number; name: string; tnBrandName: string; contactName: string; contactEmail: string; description: string; logoUrl: string; commissionRate: string; showPayout: boolean; monthlyGoal: string; lowStockThreshold: string; active: boolean };
const empty: Draft = { name: '', tnBrandName: '', contactName: '', contactEmail: '', description: '', logoUrl: '', commissionRate: '', showPayout: false, monthlyGoal: '', lowStockThreshold: '5', active: true };

export default function Brands() {
  const qc = useQueryClient();
  const brands = useQuery({ queryKey: ['admin-brands'], queryFn: () => get<AdminBrand[]>('/admin/brands') });
  const unassigned = useQuery({ queryKey: ['unassigned'], queryFn: () => get<{ brands: { name: string; products: number }[]; productsWithoutBrand: number }>('/admin/brands/unassigned') });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');

  const edit = (b: AdminBrand) => setDraft({
    id: b.id, name: b.name, tnBrandName: b.tnBrandName, contactName: b.contactName ?? '', contactEmail: b.contactEmail ?? '', description: b.description ?? '',
    logoUrl: b.logoUrl ?? '', commissionRate: b.commissionRate === null ? '' : String(b.commissionRate * 100), showPayout: b.showPayout,
    monthlyGoal: b.monthlyGoal === null ? '' : String(b.monthlyGoal), lowStockThreshold: String(b.lowStockThreshold), active: b.active,
  });
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    const body = {
      name: draft.name, tnBrandName: draft.tnBrandName, contactName: draft.contactName || null, contactEmail: draft.contactEmail || null,
      description: draft.description || null, logoUrl: draft.logoUrl || null,
      commissionRate: draft.commissionRate === '' ? null : Number(draft.commissionRate) / 100, showPayout: draft.showPayout,
      monthlyGoal: draft.monthlyGoal === '' ? null : Number(draft.monthlyGoal), lowStockThreshold: Number(draft.lowStockThreshold || 5), active: draft.active,
    };
    try {
      if (draft.id) await patch(`/admin/brands/${draft.id}`, body); else await post('/admin/brands', body);
      setDraft(null); setError('');
      qc.invalidateQueries({ queryKey: ['admin-brands'] }); qc.invalidateQueries({ queryKey: ['unassigned'] });
    } catch (err: any) { setError(err.message); }
  };
  const set = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setDraft({ ...draft!, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value });

  if (brands.error) return <ErrorBox error={brands.error} />;
  return (
    <div className="space-y-5">
      <PageTitle title="Marcas">Cada marca se une a sus productos por el campo “Marca” del producto en Tienda Nube.</PageTitle>
      {unassigned.data && unassigned.data.brands.length > 0 && (
        <Card title="Marcas de Tienda Nube sin crear aquí" subtitle="Créalas para que sus dueños puedan ver sus ventas">
          <div className="flex flex-wrap gap-2">
            {unassigned.data.brands.map((u) => (
              <Button key={u.name} variant="soft" onClick={() => setDraft({ ...empty, name: u.name, tnBrandName: u.name })}><Plus size={15} /> {u.name} · {u.products} prod.</Button>
            ))}
          </div>
        </Card>
      )}
      <Card title="Marcas" action={<Button onClick={() => setDraft({ ...empty })}><Plus size={16} /> Nueva marca</Button>}>
        {!brands.data ? <Spinner /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-[14px]">
              <thead><tr className="border-b border-line text-left text-[12px] text-muted">
                <th className="py-2 pr-3 font-medium">Marca</th><th className="py-2 pr-3 font-medium">Valor en Tienda Nube</th><th className="py-2 pr-3 text-right font-medium">Productos</th>
                <th className="py-2 pr-3 text-right font-medium">Usuarios</th><th className="py-2 pr-3 font-medium">Comisión</th><th className="py-2 pr-3 font-medium">Meta mensual</th><th className="py-2" />
              </tr></thead>
              <tbody>
                {brands.data.map((b) => (
                  <tr key={b.id} className="border-b border-line last:border-0">
                    <td className="py-2.5 pr-3 font-medium">{b.name}{!b.active && <span className="ml-2 text-[12px] text-muted">(inactiva)</span>}</td>
                    <td className="py-2.5 pr-3 text-muted">{b.tnBrandName}</td>
                    <td className="tnum py-2.5 pr-3 text-right">{num(b.products ?? 0)}</td>
                    <td className="tnum py-2.5 pr-3 text-right">{num(b.users ?? 0)}</td>
                    <td className="py-2.5 pr-3">{b.commissionRate === null ? '—' : `${pct(b.commissionRate, 1)}${b.showPayout ? ' · visible' : ' · oculta'}`}</td>
                    <td className="py-2.5 pr-3">{b.monthlyGoal ? money(b.monthlyGoal) : '—'}</td>
                    <td className="py-2.5 text-right"><Button variant="ghost" onClick={() => edit(b)} aria-label={`Editar ${b.name}`}><Pencil size={15} /></Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {draft && (
        <Card title={draft.id ? `Editar ${draft.name}` : 'Nueva marca'}>
          <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
            <Field label="Nombre visible"><input id="b-name" className={inputCls} value={draft.name} onChange={set('name')} required /></Field>
            <Field label="Valor del campo “Marca” en Tienda Nube" hint="Se compara sin distinguir mayúsculas"><input id="b-tn" className={inputCls} value={draft.tnBrandName} onChange={set('tnBrandName')} required /></Field>
            <Field label="Contacto"><input id="b-contact" className={inputCls} value={draft.contactName} onChange={set('contactName')} /></Field>
            <Field label="Email de contacto"><input id="b-email" type="email" className={inputCls} value={draft.contactEmail} onChange={set('contactEmail')} /></Field>
            <Field label="URL del logo (https)"><input id="b-logo" className={inputCls} value={draft.logoUrl} onChange={set('logoUrl')} /></Field>
            <Field label="Meta mensual de venta neta (MXN)"><input id="b-goal" type="number" min={0} className={inputCls} value={draft.monthlyGoal} onChange={set('monthlyGoal')} /></Field>
            <Field label="Comisión Paradise (%)"><input id="b-comm" type="number" min={0} max={100} step="0.1" className={inputCls} value={draft.commissionRate} onChange={set('commissionRate')} /></Field>
            <Field label="Alerta de stock bajo (unidades)"><input id="b-stock" type="number" min={0} className={inputCls} value={draft.lowStockThreshold} onChange={set('lowStockThreshold')} /></Field>
            <Field label="Descripción"><textarea id="b-desc" className={`${inputCls} py-2`} rows={2} value={draft.description} onChange={set('description')} /></Field>
            <div className="space-y-2 pt-5">
              <label className="flex items-center gap-2 text-[14px]"><input id="b-payout" type="checkbox" checked={draft.showPayout} onChange={set('showPayout')} className="h-4 w-4" /> Mostrar comisión y liquidación estimada a la marca</label>
              <label className="flex items-center gap-2 text-[14px]"><input id="b-active" type="checkbox" checked={draft.active} onChange={set('active')} className="h-4 w-4" /> Marca activa (sus usuarios pueden entrar)</label>
            </div>
            {error && <p className="text-[14px] text-down sm:col-span-2" role="alert">{error}</p>}
            <div className="flex gap-2 sm:col-span-2"><Button type="submit">Guardar</Button><Button type="button" variant="ghost" onClick={() => setDraft(null)}>Cancelar</Button></div>
          </form>
        </Card>
      )}
    </div>
  );
}
