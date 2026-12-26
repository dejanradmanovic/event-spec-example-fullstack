import type { TaskFilterChangedFilter } from '@tasklight/analytics-web';
import { useEffect, useState } from 'react';
import { useAnalytics } from '../analytics';
import { api, ApiError, type Task, type User } from '../api';
import { UpgradeButton } from '../UpgradeButton';

const FILTERS: TaskFilterChangedFilter[] = ['all', 'open', 'done'];

function matching(tasks: Task[], filter: TaskFilterChangedFilter): Task[] {
  return tasks.filter((task) => filter === 'all' || (filter === 'done') === !!task.completedAt);
}

export function Tasks(props: { user: User; onUpgraded: (user: User) => void }) {
  const analytics = useAnalytics();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [filter, setFilter] = useState<TaskFilterChangedFilter>('all');
  const [error, setError] = useState<ApiError>();

  useEffect(() => {
    api.tasks().then(setTasks, setError);
  }, []);

  async function add(form: HTMLFormElement) {
    try {
      const task = await api.createTask(String(new FormData(form).get('title')));
      form.reset();
      setTasks((current) => [task, ...current]);
      setError(undefined);
    } catch (err) {
      setError(err as ApiError);
    }
  }

  async function complete(id: string) {
    const done = await api.completeTask(id);
    setTasks((current) => current.map((task) => (task.id === id ? done : task)));
  }

  function changeFilter(next: TaskFilterChangedFilter) {
    if (next === filter) return;
    setFilter(next);
    const resultCount = matching(tasks, next).length;
    analytics.send((events) => events.taskFilterChanged({ filter: next, resultCount }));
  }

  return (
    <>
      <h1>Your tasks</h1>
      <form
        className="row"
        onSubmit={(event) => {
          event.preventDefault();
          void add(event.currentTarget);
        }}
      >
        <input name="title" aria-label="New task" placeholder="What needs doing?" required />
        <button className="primary">Add</button>
      </form>
      {error && (
        <p role="alert">
          {error.message}
          {error.status === 402 && props.user.plan === 'free' && (
            <UpgradeButton
              placement="task_limit"
              onUpgraded={(user) => {
                setError(undefined);
                props.onUpgraded(user);
              }}
            />
          )}
        </p>
      )}
      <div className="row" role="group" aria-label="Filter">
        {FILTERS.map((name) => (
          <button key={name} aria-pressed={name === filter} onClick={() => changeFilter(name)}>
            {name}
          </button>
        ))}
      </div>
      <ul>
        {matching(tasks, filter).map((task) => (
          <li key={task.id}>
            <label>
              <input
                type="checkbox"
                checked={!!task.completedAt}
                disabled={!!task.completedAt}
                onChange={() => void complete(task.id)}
              />
              {task.title}
            </label>
          </li>
        ))}
      </ul>
    </>
  );
}
