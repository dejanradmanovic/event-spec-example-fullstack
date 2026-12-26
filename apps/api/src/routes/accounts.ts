import type { FastifyInstance } from 'fastify';
import type { User } from '../db';
import { requireUser, signIn, signOut } from '../session';

const PRO_PRICE_CENTS = 900;

const credentials = {
  schema: {
    body: {
      type: 'object',
      required: ['email', 'password'],
      properties: {
        email: { type: 'string', pattern: '^[^@\\s]+@[^@\\s]+$', maxLength: 254 },
        password: { type: 'string', minLength: 8, maxLength: 200 },
      },
    },
  },
} as const;

interface Credentials {
  Body: { email: string; password: string };
}

export function accountRoutes(app: FastifyInstance): void {
  const { db, analytics } = app;

  app.post<Credentials>('/api/signup', credentials, async (request, reply) => {
    const user = db.createUser(request.body.email, request.body.password);
    if (!user) return reply.code(409).send({ error: 'That email already has an account' });

    signIn(request, reply, user);
    analytics.send(request.events.accountCreated({ plan: user.plan }));
    analytics.send(request.events.userIdentified(user.id, traits(user)));
    return reply.code(201).send(user);
  });

  app.post<Credentials>('/api/login', credentials, async (request, reply) => {
    const user = db.verifyLogin(request.body.email, request.body.password);
    if (!user) return reply.code(401).send({ error: 'Wrong email or password' });
    signIn(request, reply, user);
    return user;
  });

  app.post('/api/logout', async (request, reply) => {
    signOut(request, reply);
    return reply.code(204).send();
  });

  app.get('/api/me', async (request, reply) => request.user ?? reply.code(204).send());

  app.post('/api/upgrade', { preHandler: requireUser }, async (request) => {
    const upgraded = db.upgradeToPro(request.user!.id);
    // Already on Pro: a double click or a retry is not a second upgrade.
    if (!upgraded) return request.user;

    analytics.send(
      request.events.planUpgraded({
        fromPlan: 'free',
        toPlan: 'pro',
        priceCents: PRO_PRICE_CENTS,
        currency: 'USD',
      }),
    );
    analytics.send(request.events.userIdentified(upgraded.id, traits(upgraded)));
    return upgraded;
  });
}

function traits(user: User) {
  return { plan: user.plan, signedUpAt: user.createdAt };
}
