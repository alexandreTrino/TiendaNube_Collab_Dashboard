/**
 * Crea (o actualiza) un usuario administrador de Paradise.
 * Uso: npm run create-admin -w backend -- admin@paradisemx.shop "Nombre" 'ContraseñaSegura123'
 */
import { migrate } from '../db/migrate.js';
import { pool } from '../db/pool.js';
import { hashPassword, passwordProblems } from '../auth/session.js';

async function main() {
  const [email, name, password] = process.argv.slice(2);
  if (!email || !name || !password) {
    console.error('Uso: create-admin <email> "<nombre>" <contraseña>');
    process.exit(1);
  }
  const problem = passwordProblems(password);
  if (problem) throw new Error(problem);
  await migrate();
  await pool.query(
    `INSERT INTO users (email, name, password_hash, role) VALUES (lower($1), $2, $3, 'admin')
     ON CONFLICT ((lower(email))) DO UPDATE SET name = EXCLUDED.name, password_hash = EXCLUDED.password_hash, role = 'admin', active = true`,
    [email, name, await hashPassword(password)],
  );
  console.log(`Admin listo: ${email}`);
  await pool.end();
}

main().catch((e) => { console.error(e); process.exit(1); });
