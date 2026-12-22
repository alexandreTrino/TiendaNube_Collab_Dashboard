import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarClock } from 'lucide-react';
import type { CustomerDetail as CD } from '../api/types';
import { BarList } from '../components/charts';
import { ContactLinks, marketingLabel, SEGMENTS, SegmentPill } from '../components/customers';
import { Card, ErrorBox, Spinner } from '../components/ui';
import { dateTime, money, money2, num, shortDate, todayMx } from '../lib/format';
import { useDash } from '../lib/session';
import { ago } from './Customers';

export default function CustomerDetail() {
  const { code } = useParams();
  const q = useDash<CD>(`/customers/${code}`);
  const back = <Link to="/clientes" className="inline-flex items-center gap-1 text-[14px] text-muted hover:text-ink"><ArrowLeft size={16} /> Clientes</Link>;
  if (q.error) return <div className="space-y-4">{back}<ErrorBox error={q.error} /></div>;
  if (!q.data) return <Spinner />;
  const d = q.data;
  const place = [d.city !== d.province ? d.city : null, d.province].filter(Boolean).join(', ');
  const overdue = d.rhythm !== null && d.rhythm.nextDate < todayMx();
  return (
    <div className="space-y-5">
      {back}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="font-display text-[26px] font-semibold leading-tight sm:text-[32px]">{d.contact?.name ?? `Cliente ${d.code}`}</h1>
        <SegmentPill id={d.segment} />
        <p className="w-full text-[14px] text-muted">{place || 'Ubicación sin dato'} · cliente desde el {shortDate(d.first, true)} · {SEGMENTS[d.segment].hint.toLowerCase()}</p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { l: 'Compras de tu marca', v: num(d.orders), n: `${num(d.units)} ${d.units === 1 ? 'unidad' : 'unidades'}` },
          { l: 'Venta neta total', v: money(d.revenue), n: 'En todo el historial' },
          { l: 'Ticket promedio', v: money(d.avgTicket), n: 'Por pedido' },
          { l: 'Última compra', v: shortDate(d.last), n: ago(d.daysSinceLast) },
        ].map((k) => (
          <div key={k.l} className="card p-4">
            <div className="text-[13px] text-muted">{k.l}</div>
            <div className="mt-1 font-display text-[26px] font-semibold leading-none">{k.v}</div>
            <div className="mt-2 text-[13px] text-muted">{k.n}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Contacto">
          {d.contact ? (
            <div className="space-y-2">
              <ContactLinks contact={d.contact} />
              <p className="text-[13px] text-muted">{marketingLabel(d.contact.acceptsMarketing)}</p>
            </div>
          ) : (
            <p className="text-[14px] text-muted">{d.contactAllowed ? 'Los datos de este cliente se están cargando. Vuelve en unos minutos.' : 'Tu marca no tiene activado el acceso a los datos personales de sus clientes.'}</p>
          )}
        </Card>
        <Card title="Próxima compra estimada">
          {d.rhythm ? (
            <div className="flex gap-3">
              <CalendarClock size={20} className="mt-1 shrink-0 text-series" aria-hidden />
              <div>
                <div className="font-display text-[22px] font-semibold leading-tight">{shortDate(d.rhythm.nextDate, true)}</div>
                <p className="mt-1 text-[13px] text-muted">
                  {d.rhythm.source === 'own' ? `Suele comprar cada ${num(d.rhythm.days)} días.` : `Según lo típico en tu marca: ${num(d.rhythm.days)} días.`}
                  {overdue && d.contact?.acceptsMarketing !== false && ' La fecha ya pasó: buen momento para invitarlo a volver.'}
                </p>
              </div>
            </div>
          ) : <p className="text-[14px] text-muted">Aún no hay suficientes recompras en tu marca para estimarla.</p>}
        </Card>
        <Card title="Lo que más se lleva">
          <BarList format={num} rows={d.products.slice(0, 4).map((x) => ({ key: x.productId ?? x.name, label: x.name, value: x.units, hint: money(x.revenue) }))} />
        </Card>
      </div>

      <Card title="Historial de compras" subtitle="Solo pedidos pagados y solo productos de tu marca">
        <ul className="divide-y divide-line">
          {d.history.map((h) => (
            <li key={h.number} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3 text-[14px]">
              <div>
                <div><span className="tnum font-medium">#{h.number}</span> <span className="text-muted">· {dateTime(h.at)}</span></div>
                <ul className="mt-1 text-[13px]">
                  {h.items.map((i, k) => <li key={k}>{num(i.quantity)} × {i.name}{i.variant && <span className="text-muted"> · {i.variant}</span>}</li>)}
                </ul>
              </div>
              <span className="tnum font-medium">{money2(h.net)}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
