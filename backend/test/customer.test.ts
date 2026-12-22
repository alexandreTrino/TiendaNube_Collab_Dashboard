import { describe, expect, it } from 'vitest';
import { customerKey, extractContact } from '../src/tiendanube/customer.js';

const raw = {
  contact_email: ' Ana@Example.com ', contact_phone: '+52 00 0000 1234', contact_name: 'Ana  Núñez', contact_identification: 'XAXX010101000',
  shipping_address: { address: 'Calle 1', zipcode: '01000' }, note: 'tocar el timbre', client_details: { browser_ip: '1.2.3.4' },
};

describe('datos de contacto', () => {
  it('solo lee nombre, correo, teléfono y si acepta promociones', () => {
    expect(extractContact(raw)).toEqual({ name: 'Ana Núñez', email: 'ana@example.com', phone: '+52 00 0000 1234', acceptsMarketing: null });
    expect(extractContact({ ...raw, customer: { accepts_marketing: false } }).acceptsMarketing).toBe(false);
  });
});

describe('seudónimo del cliente', () => {
  it('reconoce a la misma persona y no revela sus datos', () => {
    const key = customerKey(raw, 's')!;
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(customerKey({ contact_email: 'ana@example.com' }, 's')).toBe(key);
    // El objeto customer (que depende del permiso del token) no cambia el seudónimo.
    expect(customerKey({ ...raw, customer: { id: 7, email: 'otra@example.com' } }, 's')).toBe(key);
    expect(customerKey(raw, 'otra clave')).not.toBe(key);
  });
  it('sin correo usa el teléfono, luego el id, y si no hay nada no inventa un cliente', () => {
    expect(customerKey({ contact_phone: '+52 1 00 0000 1234' }, 's')).toBe(customerKey({ contact_phone: '0000001234' }, 's'));
    expect(customerKey({ customer: { id: 7 } }, 's')).toBeTruthy();
    expect(customerKey({ contact_email: '', customer: null }, 's')).toBeNull();
  });
});
