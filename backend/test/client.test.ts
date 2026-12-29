import { describe, expect, it } from 'vitest';
import { invalidFieldsIn, TnClient } from '../src/tiendanube/client.js';

describe('campos rechazados por la API', () => {
  it('lee los campos del mensaje de error', () => {
    const body = '{ "code": 404, "message": "Not Found", "description": "Invalid fields for this resource: shipping_cost_customer" }';
    expect(invalidFieldsIn(body)).toEqual(['shipping_cost_customer']);
    expect(invalidFieldsIn('{"description":"Invalid fields for this resource: a, b"}')).toEqual(['a', 'b']);
    expect(invalidFieldsIn('{"description":"Last page is 0"}')).toEqual([]);
  });

  it('quita el campo rechazado y repite la llamada', async () => {
    const urls: string[] = [];
    const fakeFetch = (async (url: string) => {
      urls.push(url);
      const fields = new URL(url).searchParams.get('fields') ?? '';
      if (fields.split(',').includes('campo_malo')) {
        return new Response('{"code":404,"message":"Not Found","description":"Invalid fields for this resource: campo_malo"}', { status: 404 });
      }
      return new Response('[{"id":1}]', { status: 200 });
    }) as unknown as typeof fetch;
    const client = new TnClient({ storeId: '1', accessToken: 't' }, fakeFetch);
    const { data } = await client.get('/products', { fields: 'id,campo_malo,name' });
    expect(data).toEqual([{ id: 1 }]);
    expect(urls).toHaveLength(2);
    expect(new URL(urls[1]).searchParams.get('fields')).toBe('id,name');
    // Las llamadas siguientes ya no lo piden.
    await client.get('/products', { fields: 'id,campo_malo' });
    expect(urls).toHaveLength(3);
    expect(new URL(urls[2]).searchParams.get('fields')).toBe('id');
  });

  it('otros errores se siguen reportando', async () => {
    const fakeFetch = (async () => new Response('{"code":401,"message":"Unauthorized"}', { status: 401 })) as unknown as typeof fetch;
    const client = new TnClient({ storeId: '1', accessToken: 't' }, fakeFetch);
    await expect(client.get('/orders')).rejects.toThrow(/401/);
  });

  it('si no puede usar aggregates, pide los pedidos sin él', async () => {
    const urls: string[] = [];
    const fakeFetch = (async (url: string) => {
      urls.push(url);
      return new URL(url).searchParams.has('aggregates')
        ? new Response('{"code":403,"message":"Forbidden"}', { status: 403 }) : new Response('[{"id":1}]', { status: 200 });
    }) as unknown as typeof fetch;
    const client = new TnClient({ storeId: '1', accessToken: 't' }, fakeFetch);
    expect((await client.get('/orders', { aggregates: 'fulfillment_orders', status: 'any' })).data).toEqual([{ id: 1 }]);
    await client.get('/orders', { aggregates: 'fulfillment_orders' });
    expect(urls.map((u) => new URL(u).searchParams.get('aggregates'))).toEqual(['fulfillment_orders', null, null]);
    expect(new URL(urls[1]).searchParams.get('status')).toBe('any');
  });
});
