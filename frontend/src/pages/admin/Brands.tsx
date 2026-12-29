import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, TriangleAlert } from 'lucide-react';
import { get, patch, post } from '../../api/client';
import type { AdminBrand } from '../../api/types';
import { Button, Card, CheckField, ErrorBox, Field, PageTitle, Spinner, inputCls } from '../../components/ui';
import { money, num, pct } from '../../lib/format';

type Draft = { id?: number; name: string; tnBrandName: string; contactName: string; contactEmail: string; description: string; logoUrl: string; commissionRate: string; showPayout: boolean; monthlyGoal: string; lowStockThreshold: string; active: boolean; reportEmails: string; reportToUsers: boolean; customersPanel: boolean; customersContact: boolean; showCosts: boolean };
const empty: Draft = { name: '', tnBrandName: '', contactName: '', contactEmail: '', description: '', logoUrl: '', commissionRate: '', showPayout: false, monthlyGoal: '', lowStockThreshold: '5', active: true, reportEmails: '', reportToUsers: true, customersPanel: false, customersContact: false, showCosts: false };

/** Separa la lista de correos (por comas, espacios, punto y coma o saltos de línea) y quita repetidos. */
const parseEmails = (text: string) => [...new Set(text.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean))];
const looksLikeEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

const customersLabel = (b: AdminBrand) =>
  b.customersContact ? 'Acceso completo' : b.customersPanel ? 'Solo insights' : <span className="text-muted">Sin acceso</span>;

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
    reportEmails: (b.reportEmails ?? []).join(', '), reportToUsers: b.reportToUsers ?? true,
    customersPanel: b.customersPanel ?? false, customersContact: b.customersContact ?? false, showCosts: b.showCosts ?? false,
  });
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft) return;
    const reportEmails = parseEmails(draft.reportEmails);
    const bad = reportEmails.filter((em) => !looksLikeEmail(em));
    if (bad.length) { setError(`Revisa estos correos del reporte semanal: ${bad.join(', ')}`); return; }
    const body = {
      name: draft.name, tnBrandName: draft.tnBrandName, contactName: draft.contactName || null, contactEmail: draft.contactEmail || null,
      description: draft.description || null, logoUrl: draft.logoUrl || null,
      commissionRate: draft.commissionRate === '' ? null : Number(draft.commissionRate) / 100, showPayout: draft.showPayout,
      monthlyGoal: draft.monthlyGoal === '' ? null : Number(draft.monthlyGoal), lowStockThreshold: Number(draft.lowStockThreshold || 5), active: draft.active,
      reportEmails, reportToUsers: draft.reportToUsers, customersPanel: draft.customersPanel, customersContact: draft.customersContact, showCosts: draft.showCosts,
    };
    try {
      if (draft.id) await patch(`/admin/brands/${draft.id}`, body); else await post('/admin/brands', body);
      setDraft(null); setError('');
      qc.invalidateQueries({ queryKey: ['admin-brands'] }); qc.invalidateQueries({ queryKey: ['unassigned'] });
    } catch (err: any) { setError(err.message); }
  };
  const set = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setDraft({ ...draft!, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value });

  /** Los niveles van en orden: el completo incluye el panel, y sin panel no hay datos personales. */
  const setPanel = (on: boolean) => setDraft({ ...draft!, customersPanel: on, customersContact: on && draft!.customersContact });
  const setContact = (on: boolean) => setDraft({ ...draft!, customersContact: on, customersPanel: on || draft!.customersPanel });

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
            <table className="w-full min-w-[880px] text-[14px]">
              <thead><tr className="border-b border-line text-left text-[12px] text-muted">
                <th className="py-2 pr-3 font-medium">Marca</th><th className="py-2 pr-3 font-medium">Valor en Tienda Nube</th><th className="py-2 pr-3 text-right font-medium">Productos</th>
                <th className="py-2 pr-3 text-right font-medium">Usuarios</th><th className="py-2 pr-3 font-medium">Comisión</th><th className="py-2 pr-3 font-medium">Meta mensual</th><th className="py-2 pr-3 font-medium">Clientes</th><th className="py-2 pr-3 font-medium">Reporte semanal</th><th className="py-2" />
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
                    <td className="py-2.5 pr-3">{customersLabel(b)}</td>
                    <td className="py-2.5 pr-3">{b.reportRecipients ? `${num(b.reportRecipients)} destinatario(s)` : <span className="text-muted">Nadie lo recibe</span>}</td>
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
            <Field label="Nombre de la marca" htmlFor="b-name" hint="Así aparece en el panel de la marca."
              help="El nombre que la marca ve en su panel, en su perfil y en el correo semanal. Escríbelo como quieras que se lea: con mayúsculas, acentos o espacios.">
              <input id="b-name" className={inputCls} value={draft.name} onChange={set('name')} placeholder="Ej. We Flow" required />
            </Field>
            <Field label="Marca en Tienda Nube" htmlFor="b-tn" hint="Igual que en el campo “Marca” de tus productos."
              help={<>Es lo que une esta marca con sus productos: cada producto cuyo campo “Marca” en Tienda Nube tenga este texto se cuenta para ella. Las mayúsculas no importan, pero las letras y los espacios sí: “Paradise” y “Paradise MX” son marcas distintas.</>}>
              <input id="b-tn" className={inputCls} value={draft.tnBrandName} onChange={set('tnBrandName')} placeholder="Ej. We Flow" required />
            </Field>
            <Field label="Persona de contacto" htmlFor="b-contact" hint="Opcional."
              help="El responsable de la marca, por ejemplo su CEO. Es solo informativo: aparece en el perfil de la marca.">
              <input id="b-contact" className={inputCls} value={draft.contactName} onChange={set('contactName')} placeholder="Ej. Ana López" />
            </Field>
            <Field label="Email del contacto" htmlFor="b-email" hint="Opcional."
              help={<>El correo de esa persona, para tenerlo a mano; aparece en el perfil de la marca. No da acceso al panel ni recibe el reporte semanal por sí solo: para eso, agrégalo abajo en <strong>Reporte semanal</strong> o crea un usuario en <strong>Usuarios</strong>.</>}>
              <input id="b-email" type="email" className={inputCls} value={draft.contactEmail} onChange={set('contactEmail')} placeholder="nombre@marca.com" />
            </Field>
            <Field label="Logo (enlace a la imagen)" htmlFor="b-logo" hint="Opcional. Debe empezar con https://"
              help={<>Enlace directo a una imagen del logo, de preferencia cuadrada (PNG o JPG). Aparece en el perfil de la marca; si lo dejas vacío, se muestran sus iniciales. Tip: abre el logo en tu tienda, haz clic derecho › “Copiar dirección de imagen” y pégalo aquí.</>}>
              <input id="b-logo" type="url" className={inputCls} value={draft.logoUrl} onChange={set('logoUrl')} placeholder="https://…/logo.png" />
            </Field>
            <Field label="Meta de ventas del mes (MXN)" htmlFor="b-goal" hint="Opcional. En venta neta."
              help={<>Cuánto se espera que la marca venda cada mes, en pesos. En su panel aparece una barra con lo vendido en el mes, el avance y una proyección al cierre. Se mide en <strong>venta neta</strong>: el precio de los productos menos los descuentos, sin contar el envío. Déjala vacía si no quieres mostrar una meta.</>}>
              <input id="b-goal" type="number" min={0} className={inputCls} value={draft.monthlyGoal} onChange={set('monthlyGoal')} placeholder="Ej. 50000" />
            </Field>
            <Field label="Comisión de Paradise (%)" htmlFor="b-comm" hint="Opcional. Porcentaje sobre la venta neta."
              help="El porcentaje de cada venta de esta marca que le corresponde a Paradise. Con él se calcula la liquidación estimada, es decir, lo que le toca a la marca. La marca solo lo ve si activas la casilla “La marca ve su comisión y liquidación”.">
              <input id="b-comm" type="number" min={0} max={100} step="0.1" className={inputCls} value={draft.commissionRate} onChange={set('commissionRate')} placeholder="Ej. 35" />
            </Field>
            <Field label="Aviso de stock bajo (unidades)" htmlFor="b-stock" hint="Si lo dejas vacío, se usa 5."
              help="Cuando a un producto o variante le quedan estas unidades o menos, el panel de la marca lo marca como “stock bajo” para que sepa que hay que reponer. También se marca si, al ritmo de ventas actual, alcanza para menos de 14 días.">
              <input id="b-stock" type="number" min={0} className={inputCls} value={draft.lowStockThreshold} onChange={set('lowStockThreshold')} placeholder="5" />
            </Field>
            <Field label="Descripción corta" htmlFor="b-desc" hint="Opcional."
              help="Una frase sobre la marca que aparece bajo su nombre, en su perfil. Si la dejas vacía, dice “Marca colaboradora de Paradise MX”.">
              <textarea id="b-desc" className={`${inputCls} py-2`} rows={2} value={draft.description} onChange={set('description')} placeholder="Ej. Cuidado personal natural y vegano" />
            </Field>
            <div className="space-y-2 sm:pt-6">
              <CheckField id="b-payout" label="La marca ve su comisión y liquidación" checked={draft.showPayout} onChange={set('showPayout')}
                help="Si la activas, la marca ve en su panel la comisión de Paradise y cuánto le corresponde a ella (estimado) en cada período. Si está apagada, solo los administradores lo ven." />
              <CheckField id="b-costs" label="La marca ve los gastos del período" checked={draft.showCosts} onChange={set('showCosts')}
                help="Si la activas, la marca ve en su Resumen cuánto se fue en descuentos, envíos, costo de Tienda Nube y comisión del medio de pago, solo por sus productos. Si está apagada, solo los administradores lo ven." />
              <CheckField id="b-active" label="Marca activa" checked={draft.active} onChange={set('active')}
                help="Mientras esté activa, los usuarios de esta marca pueden entrar a su panel. Si la desactivas, pierden el acceso, pero no se borra ningún dato y puedes reactivarla cuando quieras." />
            </div>
            <fieldset className="space-y-2 border-t border-line pt-4 sm:col-span-2">
              <legend className="sr-only">Clientes de la marca</legend>
              <p className="text-[15px] font-semibold">Clientes de la marca</p>
              <p className="text-[13px] text-muted">Son dos niveles de acceso. Si no activas ninguno, la marca no ve nada sobre sus clientes.</p>
              <CheckField id="b-cust-panel" label="Nivel 1: insights de clientes, sin datos personales" checked={draft.customersPanel} onChange={(e) => setPanel(e.target.checked)}
                help="Agrega la sección Clientes a su panel: clientes nuevos por período, cuántos regresan, cada cuánto recompran, segmentos y sugerencias. No identifica a nadie: cada cliente aparece con un código, sin nombre, correo ni teléfono." />
              <CheckField id="b-cust-contact" label="Nivel 2: acceso completo, con nombre, correo y teléfono" checked={draft.customersContact} onChange={(e) => setContact(e.target.checked)}
                help="Incluye el nivel 1 y además muestra nombre, correo y teléfono de quienes pagaron un pedido con productos de esta marca, en Clientes, en Ventas y en los archivos CSV. Nunca se muestran la dirección ni los productos de otras marcas. Si lo apagas, los datos se borran del dashboard." />
              {draft.customersContact && (
                <p className="flex gap-2 rounded-lg bg-[color-mix(in_srgb,var(--warn)_18%,transparent)] px-3 py-2 text-[13px]" role="note">
                  <TriangleAlert size={16} className="mt-0.5 shrink-0" aria-hidden />
                  <span>Antes de activarlo, confirma que el aviso de privacidad de la tienda informa que estos datos se comparten con la marca y permite negarse. Al guardar, los datos de compras anteriores se cargan solos en unos minutos.</span>
                </p>
              )}
            </fieldset>
            <fieldset className="space-y-3 border-t border-line pt-4 sm:col-span-2">
              <legend className="sr-only">Reporte semanal</legend>
              <p className="text-[15px] font-semibold">Reporte semanal por correo</p>
              <Field label="Correos que reciben el reporte" htmlFor="b-report" hint="Uno o varios, separados por comas o en líneas distintas."
                help={<>Cada lunes a las 9:00 se envía a estos correos un resumen de la semana de esta marca: venta neta, pedidos, más vendidos, avance de la meta y stock bajo. No necesitan usuario ni acceso al panel. Todos van en el mismo correo, así que cada persona ve quiénes más lo reciben.</>}>
                <textarea id="b-report" className={`${inputCls} py-2`} rows={2} value={draft.reportEmails} onChange={set('reportEmails')} placeholder="ceo@marca.com, ventas@marca.com" />
              </Field>
              <CheckField id="b-report-users" label="Enviarlo también a los usuarios de la marca" checked={draft.reportToUsers} onChange={set('reportToUsers')}
                help="Si está activada, cada usuario activo de esta marca (los que entran al panel) también recibe el reporte, aunque no esté en la lista de arriba. Nadie lo recibe dos veces." />
            </fieldset>
            {error && <p className="text-[14px] text-down sm:col-span-2" role="alert">{error}</p>}
            <div className="flex gap-2 sm:col-span-2"><Button type="submit">Guardar</Button><Button type="button" variant="ghost" onClick={() => setDraft(null)}>Cancelar</Button></div>
          </form>
        </Card>
      )}
    </div>
  );
}
