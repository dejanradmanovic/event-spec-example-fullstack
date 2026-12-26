import {
  NoopProvider,
  type IdentifyMessage,
  type TrackMessage,
} from '@dejanradmanovic/event-spec-api';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { buildApp } from '../src/app';

class RecordingProvider extends NoopProvider {
  readonly tracked: TrackMessage[] = [];
  readonly identified: IdentifyMessage[] = [];
  override async track(message: TrackMessage) {
    this.tracked.push(message);
  }
  override async identify(message: IdentifyMessage) {
    this.identified.push(message);
  }
  names() {
    return this.tracked.map((message) => message.eventName);
  }
}

let provider: RecordingProvider;
let app: FastifyInstance;
let cookie: string;

async function post(url: string, payload?: object) {
  return app.inject({
    method: 'POST',
    url,
    payload,
    headers: { cookie, 'x-anonymous-id': 'anon-1' },
  });
}

async function signUp() {
  const response = await post('/api/signup', { email: 'ana@example.com', password: 'correct horse' });
  cookie = `session=${response.cookies[0]!.value}`;
  return response.json() as { id: string; createdAt: string };
}

beforeEach(async () => {
  cookie = '';
  provider = new RecordingProvider();
  app = await buildApp({ port: 0, databasePath: ':memory:' }, provider, { logger: false });
});
afterEach(() => app.close());

test('signing up sends the new user with the browser’s anonymous ID', async () => {
  const user = await signUp();

  expect(provider.tracked).toMatchObject([
    {
      eventName: 'Account Created',
      userId: user.id,
      anonymousId: 'anon-1',
      properties: { plan: 'free' },
    },
  ]);
  expect(provider.identified).toMatchObject([
    { userId: user.id, traits: { plan: 'free', signed_up_at: user.createdAt } },
  ]);
});

test('a sign-up that fails sends nothing', async () => {
  await signUp();
  const again = await post('/api/signup', { email: 'ana@example.com', password: 'correct horse' });

  expect(again.statusCode).toBe(409);
  expect(provider.names()).toEqual(['Account Created']);
});

test('tasks send an event when created and when completed, once each', async () => {
  await signUp();
  const task = (await post('/api/tasks', { title: 'Water the plants' })).json() as { id: string };
  await post(`/api/tasks/${task.id}/complete`);
  const again = await post(`/api/tasks/${task.id}/complete`);

  expect(again.statusCode).toBe(404);
  expect(provider.names()).toEqual(['Account Created', 'Task Created', 'Task Completed']);
  expect(provider.tracked[1]!.properties).toEqual({ task_id: task.id, open_task_count: 1 });
});

test('a task over the free limit is refused and sends nothing', async () => {
  await signUp();
  for (let i = 0; i < 3; i++) await post('/api/tasks', { title: `Task ${i}` });
  const response = await post('/api/tasks', { title: 'One too many' });

  expect(response.statusCode).toBe(402);
  expect(provider.names().filter((name) => name === 'Task Created')).toHaveLength(3);
});

test('upgrading twice sends one upgrade', async () => {
  await signUp();
  await post('/api/upgrade');
  await post('/api/upgrade');

  expect(provider.names()).toEqual(['Account Created', 'Plan Upgraded']);
  expect(provider.identified.map((message) => message.traits.plan)).toEqual(['free', 'pro']);
});

test('a provider that fails does not fail the request', async () => {
  provider.track = async () => {
    throw new Error('relay is down');
  };
  const response = await post('/api/signup', { email: 'bo@example.com', password: 'correct horse' });
  expect(response.statusCode).toBe(201);
});

test('the browser can only send as the web app', async () => {
  const sent: { url: string; init: RequestInit }[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    sent.push({ url: String(url), init: init! });
    return new Response('{}', { status: 202 });
  };
  const proxied = await buildApp(
    { port: 0, databasePath: ':memory:', relay: { url: 'http://relay', apiKey: 'secret' } },
    provider,
    { logger: false },
  );
  try {
    const ok = await proxied.inject({
      method: 'POST',
      url: '/events/v1/track',
      payload: { source: 'api', event_name: 'Upgrade Clicked' },
    });
    const refused = await proxied.inject({ method: 'POST', url: '/events/v1/admin', payload: {} });

    expect(ok.statusCode).toBe(202);
    expect(refused.statusCode).toBe(400);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.url).toBe('http://relay/v1/track');
    expect(sent[0]!.init.headers).toMatchObject({ authorization: 'Bearer secret' });
    expect(JSON.parse(String(sent[0]!.init.body))).toMatchObject({ source: 'web' });
  } finally {
    globalThis.fetch = realFetch;
    await proxied.close();
  }
});
