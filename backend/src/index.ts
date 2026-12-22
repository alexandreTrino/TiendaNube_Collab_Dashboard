import { config } from './config.js';
import { createApp } from './app.js';
import { migrate } from './db/migrate.js';
import { startScheduler } from './tiendanube/sync.js';

async function main() {
  await migrate();
  const app = createApp();
  app.listen(config.port, () => console.log(`Collab Dashboard escuchando en :${config.port}`));
  if (process.env.DISABLE_SCHEDULER !== 'true') startScheduler();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
