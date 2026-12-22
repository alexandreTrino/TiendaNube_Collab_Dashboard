import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, CircleAlert, Link2, RefreshCw, Webhook } from 'lucide-react';
import { get, IS_DEMO, post } from '../../api/client';
import type { SyncStatus } from '../../api/types';
import { Button, Card, ErrorBox, PageTitle, Spinner } from '../../components/ui';
import { dateTime, num } from '../../lib/format';

export default function Sync() {
  const q = useQuery({ queryKey: ['sync'], queryFn: () => get<SyncStatus>('/admin/sync/status'), refetchInterval: 15_000 });
  const [msg, setMsg] = useState('');
  const run = async (mode: 'incremental' | 'full') => { await post('/admin/sync/run', { mode }); setMsg(mode === 'full' ? 'Carga completa iniciada: puede tardar unos minutos.' : 'Sincronización iniciada.'); setTimeout(() => q.refetch(), 3000); };
  const hooks = async () => { const r = await post<{ url: string; created: string[] }>('/admin/sync/webhooks'); setMsg(r.created.length ? `Webhooks creados: ${r.created.join(', ')}` : 'Los webhooks ya estaban registrados.'); };
  if (q.error) return <ErrorBox error={q.error} />;
  if (!q.data) return <Spinner />;
  const s = q.data;
  const every = s.syncIntervalMinutes ?? 15;
  const hooksOn = s.webhooksEnabled ?? false;
  return (
    <div className="space-y-5">
      <PageTitle title="Sincronización con Tienda Nube">
        {hooksOn
          ? `Los pedidos llegan al instante por webhooks y, además, cada ${every} minutos se revisan los cambios.`
          : `Cada ${every} minutos se revisan los pedidos y productos nuevos o modificados. Para verlos antes, usa “Sincronizar ahora”.`}
      </PageTitle>
      <div className="grid gap-4 md:grid-cols-3">
        <Card title="Conexión">
          {s.connected ? <p className="flex items-center gap-2 text-up"><CheckCircle2 size={18} /> Tienda conectada</p> : <p className="flex items-center gap-2 text-down"><CircleAlert size={18} /> Sin conectar</p>}
          {!s.connected && !IS_DEMO && <a href="/api/tiendanube/install" className="mt-3 inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-brand px-3.5 text-[14px] font-medium text-brand-ink"><Link2 size={16} /> Conectar Tienda Nube</a>}
        </Card>
        <Card title="Datos sincronizados">
          <p className="font-display text-[26px] font-semibold">{num(s.counts.orders)} <span className="text-[14px] font-normal text-muted">pedidos</span></p>
          <p className="text-[14px] text-muted">{num(s.counts.products)} productos · último pedido {s.counts.last_order ? dateTime(s.counts.last_order) : '—'}</p>
        </Card>
        {hooksOn ? (
          <Card title="Webhooks">
            <p className="font-display text-[26px] font-semibold">{num(s.webhooks.last24h)} <span className="text-[14px] font-normal text-muted">en 24 h</span></p>
            <p className="text-[14px] text-muted">{s.webhooks.pending} pendiente(s) · último {s.webhooks.last_received ? dateTime(s.webhooks.last_received) : '—'}</p>
          </Card>
        ) : (
          <Card title="Actualización automática">
            <p className="font-display text-[26px] font-semibold">cada {every} <span className="text-[14px] font-normal text-muted">min</span></p>
            <p className="text-[14px] text-muted">Las actualizaciones al instante (webhooks) requieren la app de socios de Tienda Nube.</p>
          </Card>
        )}
      </div>
      {s.customers && (
        <Card title="Clientes" subtitle="Para el panel de clientes, cada pedido pagado debe decir quién compró">
          <p className="text-[14px]">
            {num(s.customers.identified)} de {num(s.customers.paid)} pedidos pagados identifican al comprador · {num(s.customers.customers)} clientes distintos · {num(s.customers.contacts)} con datos de contacto guardados
          </p>
          {s.customers.loading && <p className="mt-2 text-[13px] text-muted">Cargando los datos de contacto de compras anteriores: tarda unos minutos.</p>}
          {s.customers.paid > 0 && s.customers.identified === 0 && !s.customers.loading && (
            <p className="mt-2 text-[13px] text-down">Ningún pedido trae al comprador. Si acabas de actualizar, espera a que termine de recargarse el histórico. Si sigue así, agrega el permiso de lectura de <strong>Clientes</strong> a la aplicación en Tienda Nube y usa “Recargar todo el histórico”.</p>
          )}
        </Card>
      )}
      <Card title="Última ejecución">
        {s.lastRun ? (
          <p className="text-[14px]">{dateTime(s.lastRun.at)} · modo {s.lastRun.mode}{s.lastRun.error ? <span className="text-down"> · error: {s.lastRun.error}</span> : <span className="text-up"> · sin errores</span>}</p>
        ) : <p className="text-[14px] text-muted">Aún no se ha sincronizado.</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={() => run('incremental')}><RefreshCw size={16} /> Sincronizar ahora</Button>
          <Button variant="ghost" onClick={() => run('full')}>Recargar todo el histórico</Button>
          {hooksOn && <Button variant="ghost" onClick={hooks}><Webhook size={16} /> Registrar webhooks</Button>}
        </div>
        {msg && <p className="mt-3 text-[13px] text-muted" role="status">{msg}</p>}
      </Card>
    </div>
  );
}
