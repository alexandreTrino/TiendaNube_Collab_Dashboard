/**
 * Único lugar donde se leen datos personales de un pedido de Tienda Nube.
 *
 * - customerKey: seudónimo estable (HMAC) para reconocer a quien vuelve a comprar. No es reversible
 *   sin la clave del servidor, y se guarda para todos los pedidos.
 * - extractContact: nombre, correo y teléfono. sync.ts solo los guarda si el pedido está pagado e
 *   incluye productos de una marca con permiso para verlos.
 *
 * La dirección, el documento de identidad, las notas y la IP no se leen nunca.
 */
import { createHash, createHmac } from 'node:crypto';
import { config } from '../config.js';

export interface Contact {
  name: string | null;
  email: string | null;
  phone: string | null;
  acceptsMarketing: boolean | null;
}
export interface OrderCustomer {
  key: string;
  contact: Contact;
}

const text = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  const s = String(v).replace(/\s+/g, ' ').trim();
  return s ? s.slice(0, max) : null;
};

export function extractContact(o: any): Contact {
  // El objeto `customer` solo llega si el token tiene permiso de Clientes; los campos contact_* vienen en el pedido.
  const c = o?.customer ?? {};
  return {
    name: text(c.name, 200) ?? text(o?.contact_name, 200),
    email: (text(o?.contact_email, 200) ?? text(c.email, 200))?.toLowerCase() ?? null,
    phone: text(o?.contact_phone, 40) ?? text(c.phone, 40),
    acceptsMarketing: typeof c.accepts_marketing === 'boolean' ? c.accepts_marketing : null,
  };
}

/**
 * Prioridad correo > teléfono > id de cliente: así el seudónimo es el mismo aunque cambien
 * los permisos del token. Devuelve null si el pedido no identifica a nadie (p. ej. venta en mostrador).
 */
export function customerKey(o: any, secret = config.jwtSecret): string | null {
  const { email, phone } = extractContact(o);
  const digits = (phone ?? '').replace(/\D/g, '');
  const id = email ? `e:${email}`
    : digits.length >= 8 ? `p:${digits.slice(-10)}`
      : o?.customer?.id ? `c:${o.customer.id}`
        : null;
  return id && createHmac('sha256', `clientes:${secret}`).update(id).digest('hex');
}

export function orderCustomer(o: any): OrderCustomer | null {
  const key = customerKey(o);
  return key ? { key, contact: extractContact(o) } : null;
}

/** Huella de la clave: si cambia JWT_SECRET, los seudónimos cambian y hay que recalcular el histórico. */
export function keyFingerprint(secret = config.jwtSecret): string {
  return createHash('sha256').update(`huella:${secret}`).digest('hex').slice(0, 12);
}
