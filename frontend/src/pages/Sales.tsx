import { Fragment, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Download, ShieldCheck } from 'lucide-react';
import { csvUrl, IS_DEMO } from '../api/client';
import type { SalesPage } from '../api/types';
import { Button, Card, Empty, ErrorBox, PageTitle, Spinner } from '../components/ui';
import { PAYMENT_LABEL, STATUS_LABEL, dateTime, money, money2, num } from '../lib/format';
import { ContactLinks } from '../components/customers';
import { useCustomerAccess, useDash, useFilters } from '../lib/session';

function StatusPill({ status, payment }: { status: string; payment: string }) {
  const cancelled = status === 'cancelled' || payment === 'refunded' || payment === 'voided';
  const pending = !cancelled && (payment === 'pending' || payment === 'authorized');
  const cls = cancelled ? 'text-down' : pending ? 'text-[#8a5a00] dark:text-[#fbb315]' : 'text-up';
  return (
    <span className={`inline-flex items-center gap-1.5 text-[13px] font-medium ${cls}`}>
      <i className="inline-block h-2 w-2 rounded-full bg-current" aria-hidden />
      {cancelled ? STATUS_LABEL.cancelled : PAYMENT_LABEL[payment] ?? payment}
    </span>
  );
}

export default function Sales() {
  const { params, f } = useFilters();
  const { contact } = useCustomerAccess();
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<number | null>(null);
  const [note, setNote] = useState('');
  useEffect(() => setPage(1), [f.from, f.to, f.status, f.province, f.brandId]);
  const q = useDash<SalesPage>('/sales', { page, pageSize: 25 });

  const exportCsv = () => {
    if (IS_DEMO) return setNote('En el prototipo la descarga está desactivada; en el dashboard real baja un CSV con estos filtros.');
    window.location.href = csvUrl(params);
  };

  if (q.error) return <ErrorBox error={q.error} />;
  const d = q.data;
  const pages = d ? Math.max(1, Math.ceil(d.total / d.pageSize)) : 1;
  return (
    <div>
      <PageTitle title="Ventas">Cada pedido que incluyó tus productos, con lo que se vendió de tu marca, descuentos y destino.</PageTitle>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="inline-flex items-center gap-2 rounded-lg bg-brand-soft px-3 py-2 text-[13px]">
          <ShieldCheck size={16} className="text-series" aria-hidden /> {contact ? 'Incluye datos personales de tus clientes: úsalos solo para atenderlos.' : 'Sin datos personales del cliente: solo estado y ciudad de envío.'}
        </p>
        <Button variant="ghost" onClick={exportCsv}><Download size={16} aria-hidden /> Exportar CSV</Button>
      </div>
      {note && <p className="mb-3 text-[13px] text-muted" role="status">{note}</p>}
      <Card>
        {!d ? <Spinner /> : d.rows.length === 0 ? <Empty title="No hay pedidos con estos filtros" /> : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-[14px]">
                <thead>
                  <tr className="border-b border-line text-left text-[12px] text-muted">
                    <th className="w-8 py-2" />
                    <th className="py-2 pr-3 font-medium">Pedido</th>
                    <th className="py-2 pr-3 font-medium">Fecha</th>
                    <th className="py-2 pr-3 font-medium">Productos de tu marca</th>
                    {contact && <th className="py-2 pr-3 font-medium">Cliente</th>}
                    <th className="py-2 pr-3 font-medium">Destino</th>
                    <th className="py-2 pr-3 font-medium">Estado</th>
                    <th className="py-2 pr-3 text-right font-medium">Unid.</th>
                    <th className="py-2 text-right font-medium">Venta neta</th>
                  </tr>
                </thead>
                <tbody>
                  {d.rows.map((r) => (
                    <Fragment key={r.orderNumber}>
                      <tr className="cursor-pointer border-b border-line hover:bg-surface-2" onClick={() => setOpen(open === r.orderNumber ? null : r.orderNumber)}>
                        <td className="py-2.5 text-muted">
                          <button aria-label={open === r.orderNumber ? 'Ocultar detalle' : 'Ver detalle'} aria-expanded={open === r.orderNumber}>
                            {open === r.orderNumber ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                          </button>
                        </td>
                        <td className="tnum py-2.5 pr-3 font-medium">#{r.orderNumber}</td>
                        <td className="py-2.5 pr-3 whitespace-nowrap">{dateTime(r.date)}</td>
                        <td className="py-2.5 pr-3">
                          <span className="line-clamp-1">{r.items.map((i) => i.name).join(', ')}</span>
                          {r.coupons.length > 0 && <span className="text-[12px] text-muted">Cupón {r.coupons.join(', ')}</span>}
                        </td>
                        {contact && <td className="py-2.5 pr-3">{r.customer?.name ?? r.customer?.email ?? <span className="text-muted">—</span>}</td>}
                        <td className="py-2.5 pr-3">{r.city ? `${r.city}, ` : ''}{r.province ?? 'Sin dato'}</td>
                        <td className="py-2.5 pr-3"><StatusPill status={r.status} payment={r.paymentStatus} /></td>
                        <td className="tnum py-2.5 pr-3 text-right">{num(r.units)}</td>
                        <td className="tnum py-2.5 text-right font-medium">{money2(r.net)}</td>
                      </tr>
                      {open === r.orderNumber && (
                        <tr className="border-b border-line bg-surface-2">
                          <td />
                          <td colSpan={contact ? 8 : 7} className="py-3 pr-3">
                            {r.customer && <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]"><span className="font-medium">{r.customer.name ?? 'Cliente'}</span> <ContactLinks contact={r.customer} /></div>}
                            <table className="w-full text-[13px]">
                              <thead><tr className="text-left text-muted"><th className="pb-1 font-medium">Producto</th><th className="pb-1 font-medium">SKU</th><th className="pb-1 text-right font-medium">Cant.</th><th className="pb-1 text-right font-medium">Precio</th><th className="pb-1 text-right font-medium">Descuento</th><th className="pb-1 text-right font-medium">Neto</th></tr></thead>
                              <tbody>
                                {r.items.map((i, k) => (
                                  <tr key={k}>
                                    <td className="py-1">{i.name}{i.variant && <span className="text-muted"> · {i.variant}</span>}</td>
                                    <td className="py-1 text-muted">{i.sku ?? '—'}</td>
                                    <td className="tnum py-1 text-right">{i.quantity}</td>
                                    <td className="tnum py-1 text-right">{money2(i.unitPrice)}</td>
                                    <td className="tnum py-1 text-right">{i.discount ? `−${money2(i.discount)}` : '—'}</td>
                                    <td className="tnum py-1 text-right font-medium">{money2(i.net)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[14px]">
              <span className="text-muted">{num(d.total)} pedidos · página {page} de {pages}</span>
              <div className="flex gap-2">
                <Button variant="ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</Button>
                <Button variant="ghost" disabled={page >= pages} onClick={() => setPage(page + 1)}>Siguiente</Button>
              </div>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
