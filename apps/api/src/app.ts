import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import type { Provider } from '@dejanradmanovic/event-spec-api';
import Fastify, { type FastifyInstance } from 'fastify';
import { resolve } from 'node:path';
import { Analytics } from './analytics';
import type { Config } from './config';
import { Database } from './db';
import { accountRoutes } from './routes/accounts';
import { browserProxyRoutes } from './routes/browser-proxy';
import { taskRoutes } from './routes/tasks';
import { registerSession } from './session';

export async function buildApp(
  config: Config,
  provider: Provider,
  { logger = true } = {},
): Promise<FastifyInstance> {
  const app = Fastify({ logger });
  app.decorate('db', new Database(config.databasePath));
  app.decorate('analytics', new Analytics(provider, app.log));
  app.addHook('onClose', async () => {
    await app.analytics.shutdown();
    app.db.close();
  });

  await app.register(cookie);
  registerSession(app);
  accountRoutes(app);
  taskRoutes(app);
  browserProxyRoutes(app, config);

  if (config.webRoot) {
    await app.register(fastifyStatic, { root: resolve(config.webRoot) });
    // The web app's own routes, such as /tasks, all load the same page.
    app.setNotFoundHandler((request, reply) =>
      request.method === 'GET' && !request.url.startsWith('/api/')
        ? reply.sendFile('index.html')
        : reply.code(404).send({ error: 'Not found' }),
    );
  }
  return app;
}
