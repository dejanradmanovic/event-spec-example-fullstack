import type { FastifyInstance } from 'fastify';
import { requireUser } from '../session';

const FREE_OPEN_TASKS = 3;

export function taskRoutes(app: FastifyInstance): void {
  const { db, analytics } = app;

  app.get('/api/tasks', { preHandler: requireUser }, async (request) =>
    db.listTasks(request.user!.id),
  );

  app.post<{ Body: { title: string } }>(
    '/api/tasks',
    {
      preHandler: requireUser,
      schema: {
        body: {
          type: 'object',
          required: ['title'],
          properties: { title: { type: 'string', minLength: 1, maxLength: 200 } },
        },
      },
    },
    async (request, reply) => {
      const user = request.user!;
      const open = db.countOpenTasks(user.id);
      if (user.plan === 'free' && open >= FREE_OPEN_TASKS) {
        return reply.code(402).send({ error: `The free plan has ${FREE_OPEN_TASKS} open tasks` });
      }
      const task = db.createTask(user.id, request.body.title);
      analytics.send(request.events.taskCreated({ taskId: task.id, openTaskCount: open + 1 }));
      return reply.code(201).send(task);
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/tasks/:id/complete',
    { preHandler: requireUser },
    async (request, reply) => {
      const task = db.completeTask(request.user!.id, request.params.id);
      if (!task) return reply.code(404).send({ error: 'No such open task' });

      const openMs = Date.parse(task.completedAt!) - Date.parse(task.createdAt);
      analytics.send(
        request.events.taskCompleted({ taskId: task.id, minutesOpen: openMs / 60_000 }),
      );
      return task;
    },
  );
}
