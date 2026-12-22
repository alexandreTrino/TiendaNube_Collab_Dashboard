import { describe, expect, it } from 'vitest';
import { reportRecipients } from '../src/routes/internal.js';

describe('destinatarios del reporte semanal', () => {
  const users = [{ email: 'Ana@Marca.com', name: 'Ana' }, { email: 'luis@marca.com', name: 'Luis' }];

  it('suma usuarios y correos extra sin repetir', () => {
    expect(reportRecipients(users, ['ana@marca.com', 'ceo@marca.com'], true)).toEqual([
      { email: 'ana@marca.com', name: 'Ana' },
      { email: 'luis@marca.com', name: 'Luis' },
      { email: 'ceo@marca.com', name: null },
    ]);
  });

  it('puede enviarse solo a la lista de correos', () => {
    expect(reportRecipients(users, ['ceo@marca.com'], false)).toEqual([{ email: 'ceo@marca.com', name: null }]);
  });

  it('sin usuarios ni correos no hay destinatarios', () => {
    expect(reportRecipients([], [], true)).toEqual([]);
  });
});
