/** Ejecuta una sincronización manual. Uso: npm run sync -w backend -- full|incremental */
import { migrate } from '../db/migrate.js';
import { pool } from '../db/pool.js';
import { runSync } from '../tiendanube/sync.js';

const mode = process.argv[2] === 'full' ? 'full' : 'incremental';
migrate()
  .then(() => runSync(mode))
  .then((r) => { console.log(r); return pool.end(); })
  .catch((e) => { console.error(e); process.exit(1); });
