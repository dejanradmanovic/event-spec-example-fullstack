import { anonymousId } from './analytics';

export interface User {
  id: string;
  email: string;
  plan: 'free' | 'pro';
}

export interface Task {
  id: string;
  title: string;
  completedAt: string | null;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: object): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    headers: {
      'x-anonymous-id': anonymousId(),
      ...(body && { 'content-type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
  });
  const data = response.status === 204 ? undefined : await response.json();
  if (!response.ok) throw new ApiError(response.status, data.error ?? data.message);
  return data as T;
}

export const api = {
  me: () => request<User | undefined>('GET', '/me'),
  signUp: (email: string, password: string) => request<User>('POST', '/signup', { email, password }),
  logIn: (email: string, password: string) => request<User>('POST', '/login', { email, password }),
  logOut: () => request<void>('POST', '/logout'),
  upgrade: () => request<User>('POST', '/upgrade'),
  tasks: () => request<Task[]>('GET', '/tasks'),
  createTask: (title: string) => request<Task>('POST', '/tasks', { title }),
  completeTask: (id: string) => request<Task>('POST', `/tasks/${id}/complete`),
};
