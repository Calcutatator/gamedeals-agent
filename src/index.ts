console.log('Initializing gamedeals-agent...');

import { app } from './lib/agent';

const port = Number(process.env.PORT ?? 3000);

console.log(`gamedeals-agent running on port ${port}`);

export default {
  port,
  hostname: '0.0.0.0',
  fetch: app.fetch,
};
