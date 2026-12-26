import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

export type Plan = 'free' | 'pro';

export interface User {
  id: string;
  email: string;
  plan: Plan;
  createdAt: string;
}

export interface Task {
  id: string;
  title: string;
  createdAt: string;
  completedAt: string | null;
}

const USER = 'id, email, plan, created_at AS createdAt';
const TASK = 'id, title, created_at AS createdAt, completed_at AS completedAt';

export class Database {
  private readonly db: DatabaseSync;

  constructor(path: string) {
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL,
        plan TEXT NOT NULL, created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id));
      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), title TEXT NOT NULL,
        created_at TEXT NOT NULL, completed_at TEXT);
    `);
  }

  /** The new user, or undefined when the email is taken. */
  createUser(email: string, password: string): User | undefined {
    const user: User = {
      id: randomUUID(),
      email,
      plan: 'free',
      createdAt: new Date().toISOString(),
    };
    const { changes } = this.db
      .prepare('INSERT INTO users VALUES (?, ?, ?, ?, ?) ON CONFLICT (email) DO NOTHING')
      .run(user.id, email, hashPassword(password), user.plan, user.createdAt);
    return changes ? user : undefined;
  }

  verifyLogin(email: string, password: string): User | undefined {
    const row = this.db
      .prepare(`SELECT ${USER}, password FROM users WHERE email = ?`)
      .get(email) as (User & { password: string }) | undefined;
    if (!row) return undefined;
    const { password: stored, ...user } = row;
    return passwordMatches(password, stored) ? user : undefined;
  }

  createSession(userId: string): string {
    const token = randomBytes(32).toString('base64url');
    this.db.prepare('INSERT INTO sessions VALUES (?, ?)').run(token, userId);
    return token;
  }

  deleteSession(token: string): void {
    this.db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  }

  userForSession(token: string): User | undefined {
    return this.db
      .prepare(`SELECT ${USER} FROM users WHERE id = (SELECT user_id FROM sessions WHERE token = ?)`)
      .get(token) as User | undefined;
  }

  /** The upgraded user, or undefined when they were already on the plan. */
  upgradeToPro(userId: string): User | undefined {
    return this.db
      .prepare(`UPDATE users SET plan = 'pro' WHERE id = ? AND plan = 'free' RETURNING ${USER}`)
      .get(userId) as User | undefined;
  }

  listTasks(userId: string): Task[] {
    return this.db
      .prepare(`SELECT ${TASK} FROM tasks WHERE user_id = ? ORDER BY created_at DESC`)
      .all(userId) as unknown as Task[];
  }

  countOpenTasks(userId: string): number {
    const row = this.db
      .prepare('SELECT count(*) AS n FROM tasks WHERE user_id = ? AND completed_at IS NULL')
      .get(userId) as { n: number };
    return row.n;
  }

  createTask(userId: string, title: string): Task {
    return this.db
      .prepare(`INSERT INTO tasks VALUES (?, ?, ?, ?, NULL) RETURNING ${TASK}`)
      .get(randomUUID(), userId, title, new Date().toISOString()) as unknown as Task;
  }

  /** The completed task, or undefined when there is no such open task. */
  completeTask(userId: string, taskId: string): Task | undefined {
    return this.db
      .prepare(
        `UPDATE tasks SET completed_at = ? WHERE id = ? AND user_id = ? AND completed_at IS NULL
         RETURNING ${TASK}`,
      )
      .get(new Date().toISOString(), taskId, userId) as Task | undefined;
  }

  close(): void {
    this.db.close();
  }
}

function hashPassword(password: string): string {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${scryptSync(password, salt, 32).toString('hex')}`;
}

function passwordMatches(password: string, stored: string): boolean {
  const [salt = '', hash = ''] = stored.split(':');
  return timingSafeEqual(
    scryptSync(password, Buffer.from(salt, 'hex'), 32),
    Buffer.from(hash, 'hex'),
  );
}
