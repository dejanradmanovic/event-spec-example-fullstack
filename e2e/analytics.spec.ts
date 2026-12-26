import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const CAPTURE = process.env.CAPTURE_URL ?? 'http://localhost:9000';
const JAEGER = process.env.JAEGER_URL ?? 'http://localhost:16686';

interface AmplitudeEvent {
  event_type: string;
  user_id?: string;
  device_id?: string;
  event_properties?: Record<string, unknown>;
  user_properties?: Record<string, unknown>;
}

interface Span {
  spanID: string;
  operationName: string;
  processID: string;
  references: { spanID: string }[];
  tags: { key: string; value: unknown }[];
}

interface Trace {
  spans: Span[];
  processes: Record<string, { serviceName: string }>;
}

/** The events of one person that reached the stand-in for Amplitude, in either of its forms. */
async function delivered(deviceId: string, userId: string): Promise<AmplitudeEvent[]> {
  const requests = (await (await fetch(`${CAPTURE}/_capture/requests?path=/amplitude`)).json()) as {
    body: { events?: AmplitudeEvent[] } | string;
  }[];
  return requests
    .flatMap(({ body }) => (typeof body === 'object' && body?.events) || [])
    .filter((event) => event.device_id === deviceId || event.user_id === userId);
}

test('a visitor becomes a user, upgrades, and every event is theirs, once', async ({ page }) => {
  const relayAuth: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/events/')) relayAuth.push(request.headers().authorization ?? '');
  });

  await page.goto('/');
  await page.getByRole('link', { name: 'Get started' }).click();
  await page.getByLabel('Email').fill(`${randomUUID()}@example.com`);
  await page.getByLabel('Password').fill('correct horse');
  const [signup] = await Promise.all([
    page.waitForResponse('**/api/signup'),
    page.getByRole('button', { name: 'Create account' }).click(),
  ]);
  const { id: userId } = (await signup.json()) as { id: string };
  const deviceId = (await signup.request().headerValue('x-anonymous-id'))!;
  const traceId = (await signup.request().headerValue('traceparent'))!.split('-')[1]!;

  const title = page.getByLabel('New task');
  for (const name of ['Water the plants', 'Call Ana', 'Book the train']) {
    await title.fill(name);
    await page.getByRole('button', { name: 'Add' }).click();
    await expect(page.getByRole('checkbox', { name })).toBeVisible();
  }
  await title.fill('One too many');
  await page.getByRole('button', { name: 'Add' }).click();
  await page.getByRole('alert').getByRole('button', { name: 'Upgrade to Pro' }).click();
  await expect(page.getByRole('alert')).toBeHidden();
  await page.getByRole('checkbox', { name: 'Call Ana' }).click();
  await expect(page.getByRole('checkbox', { name: 'Call Ana' })).toBeChecked();
  await page.getByRole('button', { name: 'done', exact: true }).click();

  await test.step('MONO-05: browser and server events belong to the same person', async () => {
    const expected = [
      'Page Viewed', 'Page Viewed', 'Page Viewed', // browser: home, signup, tasks
      'Signup Started', // browser, before there was a user
      'Account Created', // server
      'Task Created', 'Task Created', 'Task Created', // server
      'Upgrade Clicked', // browser
      'Plan Upgraded', // server
      'Task Completed', // server
      'Task Filter Changed', // browser
    ].sort();
    const tracked = async () =>
      (await delivered(deviceId, userId)).filter((event) => expected.includes(event.event_type));
    await expect
      .poll(async () => (await tracked()).map((event) => event.event_type).sort(), {
        timeout: 20_000,
      })
      .toEqual(expected);

    for (const event of await tracked()) {
      expect(event.device_id, event.event_type).toBe(deviceId);
      const beforeSignup =
        event.event_type === 'Signup Started' ||
        ['home', 'signup'].includes(String(event.event_properties?.page));
      expect(event.user_id || undefined, event.event_type).toBe(beforeSignup ? undefined : userId);
    }
  });

  await test.step('MONO-06: one trace from the browser to the API’s request to the relay', async () => {
    let trace: Trace | undefined;
    const path = () => {
      const spans = new Map(trace?.spans.map((span) => [span.spanID, span]));
      const tag = (span: Span, key: string) => span.tags.find((t) => t.key === key)?.value;
      const services: string[] = [];
      // From the API's request to the relay, up through each parent to the browser.
      let span = trace?.spans.find((s) =>
        String(tag(s, 'url.full') ?? '').endsWith(':8080/v1/track'),
      );
      while (span) {
        services.unshift(`${trace!.processes[span.processID]!.serviceName}: ${tag(span, 'analytics.event.name') ?? span.operationName}`);
        span = spans.get(span.references[0]?.spanID ?? '');
      }
      return services;
    };
    await expect
      .poll(
        async () => {
          const response = await fetch(`${JAEGER}/api/traces/${traceId}`);
          trace = response.ok ? ((await response.json()) as { data: Trace[] }).data[0] : undefined;
          return path();
        },
        { timeout: 20_000 },
      )
      .toEqual([
        expect.stringMatching(/^tasklight-web: /),
        expect.stringMatching(/^tasklight-api: POST/),
        'tasklight-api: Account Created', // the call
        'tasklight-api: Account Created', // the provider
        expect.stringMatching(/^tasklight-api: POST/),
      ]);
  });

  expect(new Set(relayAuth)).toEqual(new Set(['Bearer added-by-the-api']));
});
