import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { EventSpec } from '@tasklight/analytics-api';
import type { Analytics } from './analytics';
import type { Database, User } from './db';

declare module 'fastify' {
  interface FastifyInstance {
    db: Database;
    analytics: Analytics;
  }
  interface FastifyRequest {
    user: User | null;
    /** The API's events, sent as this request's user. */
    events: EventSpec;
  }
}

const COOKIE = 'session';

/** Finds each request's user, and binds them and their browser's anonymous ID to its events. */
export function registerSession(app: FastifyInstance): void {
  app.decorateRequest('user', null);
  app.decorateRequest('events');
  app.addHook('onRequest', async (request) => {
    const token = request.cookies[COOKIE];
    request.user = (token && app.db.userForSession(token)) || null;
    bindEvents(request);
  });
}

export function signIn(request: FastifyRequest, reply: FastifyReply, user: User): void {
  reply.setCookie(COOKIE, request.server.db.createSession(user.id), {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: request.protocol === 'https',
  });
  request.user = user;
  bindEvents(request);
}

export function signOut(request: FastifyRequest, reply: FastifyReply): void {
  const token = request.cookies[COOKIE];
  if (token) request.server.db.deleteSession(token);
  reply.clearCookie(COOKIE, { path: '/' });
}

export async function requireUser(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (!request.user) await reply.code(401).send({ error: 'Sign in first' });
}

function bindEvents(request: FastifyRequest): void {
  const anonymousId = request.headers['x-anonymous-id'];
  request.events = request.server.analytics.as({
    userId: request.user?.id,
    // Sent by the web app. It joins what the visitor did before signing up to their user.
    anonymousId: typeof anonymousId === 'string' ? anonymousId : undefined,
    attributes: { user_agent: request.headers['user-agent'], ip_address: request.ip },
  });
}
