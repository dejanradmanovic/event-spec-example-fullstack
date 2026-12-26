import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Config } from '../config';

const CALLS = ['track', 'identify', 'group', 'page', 'alias', 'flush'];

/**
 * Passes the browser's events on to the relay, and its spans to the collector. The browser
 * needs no API key and no cross-origin requests, and the relay needn't be on the internet.
 */
export function browserProxyRoutes(app: FastifyInstance, config: Config): void {
  app.post<{ Params: { call: string }; Body: Record<string, unknown> }>(
    '/events/v1/:call',
    { schema: { params: { type: 'object', properties: { call: { enum: CALLS } } }, body: { type: 'object' } } },
    async (request, reply) => {
      if (!config.relay) return reply.code(202).send();
      return forward(reply, `${config.relay.url}/v1/${request.params.call}`, {
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${config.relay.apiKey}`,
          'user-agent': request.headers['user-agent'] ?? '',
          'x-forwarded-for': request.ip,
        },
        // The browser can only send as the web app, whatever it claims.
        body: JSON.stringify({ ...request.body, source: 'web' }),
      });
    },
  );

  app.post<{ Body: object }>('/telemetry/v1/traces', async (request, reply) => {
    if (!config.otlpEndpoint) return reply.code(202).send();
    return forward(reply, `${config.otlpEndpoint}/v1/traces`, {
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request.body),
    });
  });
}

async function forward(reply: FastifyReply, url: string, init: RequestInit) {
  try {
    const response = await fetch(url, {
      ...init,
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
    });
    return reply
      .code(response.status)
      .type(response.headers.get('content-type') ?? 'application/json')
      .send(await response.text());
  } catch (err) {
    reply.log.warn({ err, url }, 'could not forward a browser request');
    return reply.code(502).send({ error: 'Upstream unavailable' });
  }
}
