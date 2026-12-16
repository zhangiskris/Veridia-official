import { createApp } from './app';
import { isDatabaseConfigured } from './db';

const port = Number(process.env.PORT) || 3001;
const app = createApp();

app.listen(port, () => {
  console.log(`veridia-official-server listening on port ${port}`);
  if (!isDatabaseConfigured) {
    console.warn(
      'DATABASE_URL is not set: /healthz and /api/site-config (default) only; other APIs return 503.',
    );
  }
});
