import { context, propagation, trace } from '@opentelemetry/api';
import { W3CTraceContextPropagator } from '@opentelemetry/core';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { registerInstrumentations } from '@opentelemetry/instrumentation';
import { FetchInstrumentation } from '@opentelemetry/instrumentation-fetch';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { BatchSpanProcessor, StackContextManager, TracerProvider } from '@opentelemetry/sdk-trace';

/**
 * Traces the app's requests. Each one carries its trace context, so the API's spans, and its
 * own requests to the relay, continue the browser's trace. That needs no OtelHook here: the
 * hook needs a context that survives `await`, which browsers don't have.
 */
export function startTelemetry(): void {
  const provider = new TracerProvider({
    resource: resourceFromAttributes({ 'service.name': 'tasklight-web' }),
    spanProcessors: [
      new BatchSpanProcessor({
        exporter: new OTLPTraceExporter({ url: `${window.location.origin}/telemetry/v1/traces` }),
        scheduledDelayMillis: 1000,
      }),
    ],
  });
  context.setGlobalContextManager(new StackContextManager().enable());
  trace.setGlobalTracerProvider(provider);
  propagation.setGlobalPropagator(new W3CTraceContextPropagator());
  registerInstrumentations({
    instrumentations: [new FetchInstrumentation({ ignoreUrls: [/\/telemetry\//] })],
  });
}
