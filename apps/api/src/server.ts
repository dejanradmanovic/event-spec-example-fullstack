import { relayProvider } from './analytics';
import { buildApp } from './app';
import { loadConfig } from './config';

const config = loadConfig(process.env);
const app = await buildApp(config, relayProvider(config.relay));
if (!config.relay) app.log.warn('EVENT_SPEC_RELAY_URL is not set: events are logged, not sent');

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void app.close());
}
await app.listen({ port: config.port, host: '127.0.0.1' });
