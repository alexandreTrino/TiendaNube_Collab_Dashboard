import { Mail, MessageCircle, Moon, Repeat, Sparkles, Star, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { ContactInfo, SegmentId } from '../api/types';
import { whatsappUrl } from '../lib/format';

/** Los límites (3 pedidos, 90 y 180 días) están en backend/src/services/customers-core.ts. */
export const SEGMENTS: Record<SegmentId, { label: string; one: string; hint: string; Icon: LucideIcon }> = {
  fan: { label: 'Fans', one: 'Fan', hint: '3 o más compras, la última en los últimos 90 días', Icon: Star },
  repeat: { label: 'Recurrentes', one: 'Recurrente', hint: '2 compras, la última en los últimos 90 días', Icon: Repeat },
  first: { label: 'Primera compra', one: 'Primera compra', hint: '1 compra en los últimos 90 días: falta conquistar la segunda', Icon: Sparkles },
  at_risk: { label: 'En riesgo', one: 'En riesgo', hint: 'Entre 91 y 180 días sin comprar', Icon: TriangleAlert },
  dormant: { label: 'Dormidos', one: 'Dormido', hint: 'Más de 180 días sin comprar', Icon: Moon },
};
export const SEGMENT_ORDER: SegmentId[] = ['fan', 'repeat', 'first', 'at_risk', 'dormant'];

export function SegmentPill({ id }: { id: SegmentId }) {
  const { one, hint, Icon } = SEGMENTS[id];
  return (
    <span title={hint} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-surface-2 px-2 py-0.5 text-[12px] font-medium">
      <Icon size={13} className="text-muted" aria-hidden /> {one}
    </span>
  );
}

/** Correo y WhatsApp como enlaces. No detiene el clic de la fila que lo contiene. */
export function ContactLinks({ contact, compact = false }: { contact: Pick<ContactInfo, 'email' | 'phone'>; compact?: boolean }) {
  const wa = whatsappUrl(contact.phone);
  const cls = 'inline-flex items-center gap-1 text-series hover:underline';
  if (!contact.email && !contact.phone) return <span className="text-[13px] text-muted">Sin correo ni teléfono</span>;
  return (
    <span className={`flex text-[13px] ${compact ? 'flex-col' : 'flex-wrap gap-x-4 gap-y-1'}`} onClick={(e) => e.stopPropagation()}>
      {contact.email && <a className={cls} href={`mailto:${contact.email}`}><Mail size={13} aria-hidden /> {contact.email}</a>}
      {contact.phone && (wa
        ? <a className={cls} href={wa} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${contact.phone}`}><MessageCircle size={13} aria-hidden /> {contact.phone}</a>
        : <span>{contact.phone}</span>)}
    </span>
  );
}

export const marketingLabel = (v: boolean | null | undefined) =>
  v === true ? 'Acepta recibir promociones' : v === false ? 'No quiere recibir promociones' : 'No sabemos si acepta promociones';
