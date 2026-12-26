export interface Config {
  port: number;
  databasePath: string;
  /** The built web app. The API serves it, so the browser talks to one origin. */
  webRoot?: string;
  /** The event-spec relay. Without it, events are checked and logged but not sent. */
  relay?: { url: string; apiKey: string };
  otlpEndpoint?: string;
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const { EVENT_SPEC_RELAY_URL: url, EVENT_SPEC_RELAY_API_KEY: apiKey } = env;
  return {
    port: Number(env.PORT ?? 3000),
    databasePath: env.DATABASE_PATH ?? 'tasklight.db',
    webRoot: env.WEB_ROOT,
    relay: url && apiKey ? { url, apiKey } : undefined,
    otlpEndpoint: env.OTEL_EXPORTER_OTLP_ENDPOINT,
  };
}
