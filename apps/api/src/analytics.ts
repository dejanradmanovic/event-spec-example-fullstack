import {
  Client,
  NoopProvider,
  ValidationHook,
  type Provider,
  type TransactionContext,
} from '@dejanradmanovic/event-spec-api';
import { LoggingHook } from '@dejanradmanovic/event-spec-hooks-logging';
import { OtelHook } from '@dejanradmanovic/event-spec-hooks-otel';
import { EventSpecProvider } from '@dejanradmanovic/event-spec-provider';
import { EventSpec, destinationProviders, schemaLookup } from '@tasklight/analytics-api';
import type { FastifyBaseLogger } from 'fastify';
import type { Config } from './config';

/**
 * Sends the API's events without holding up or failing the request they belong to: a handler
 * calls `send` and carries on. `shutdown` waits for what is still on its way.
 */
export class Analytics {
  private readonly client: Client;
  private readonly pending = new Set<Promise<void>>();

  constructor(
    provider: Provider,
    private readonly log: FastifyBaseLogger,
  ) {
    this.client = new Client({
      namedProviders: destinationProviders({ relay: provider }),
      hooks: [
        new OtelHook(),
        new ValidationHook(schemaLookup),
        new LoggingHook({
          // pino takes the fields first.
          logger: {
            debug: (message, fields) => log.debug(fields, message),
            info: (message, fields) => log.info(fields, message),
            warn: (message, fields) => log.warn(fields, message),
            error: (message, fields) => log.error(fields, message),
          },
        }),
      ],
      logger: { warn: (message, fields) => log.warn(fields ?? {}, message) },
    });
  }

  /** The generated events, sent as the person in `context`. */
  as(context: TransactionContext): EventSpec {
    return new EventSpec(this.client.withTransaction(context));
  }

  send(call: Promise<void>): void {
    const settled = call
      .catch((err: unknown) => this.log.error({ err }, 'analytics event not sent'))
      .finally(() => this.pending.delete(settled));
    this.pending.add(settled);
  }

  async shutdown(): Promise<void> {
    await Promise.all(this.pending);
    await this.client.shutdown().catch((err: unknown) => this.log.error({ err }, 'analytics shutdown'));
  }
}

export function relayProvider(relay: Config['relay']): Provider {
  return relay
    ? new EventSpecProvider({ baseURL: relay.url, apiKey: relay.apiKey, source: 'api' })
    : new NoopProvider();
}
