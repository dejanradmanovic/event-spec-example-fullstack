# event-spec-example-fullstack

A full-stack TypeScript monorepo that uses [event-spec](https://github.com/dejanradmanovic/event-spec):
a React app, a Node API, and the specs of the analytics events they send, in one repository. A
change to an event, its generated code and the code that sends it is one pull request.

The app is Tasklight, a small to-do list with a paid plan. It is an example: copy what is useful.

```
event-spec.yaml          the workspace, in local registry mode
specs/                   one YAML file per event version
sources/                 web.yaml and api.yaml: which events each app sends
destinations/            where they go: the event-spec relay
packages/analytics-web   generated from sources/web.yaml, committed
packages/analytics-api   generated from sources/api.yaml, committed
apps/web                 React and Vite
apps/api                 Node and Fastify
infra/, scripts/         the local relay and its setup
```

## Running it

You need Node 24 or later, pnpm, and Docker. GitHub Packages asks for a token even for public
packages, so give pnpm one with the `read:packages` scope, once:

```bash
pnpm config set "//npm.pkg.github.com/:_authToken" "<your token>"
```

Then:

```bash
pnpm install
pnpm dev
```

`pnpm dev` starts the relay and its services in Docker, publishes the specs to it, and runs both
apps. No analytics vendor account is needed: a stand-in for Amplitude records what it is sent.

| | |
|---|---|
| The app | http://localhost:5173 |
| What Amplitude would have received | http://localhost:9000/_capture/requests |
| Traces | http://localhost:16686 |

`pnpm infra:down` stops the services. The relay forgets everything then, which is also how to
start over after editing a spec it has already been sent: a published version can't change.

## Who sends what

| The web app: what people do | The API: what happened |
|---|---|
| `page_viewed` | `account_created` |
| `signup_started` | `user_identified` |
| `upgrade_clicked` | `plan_upgraded` |
| `task_filter_changed` | `task_created`, `task_completed` |

Each event has one owner, so nothing is counted twice. A click is the browser's to report. An
account, a task or an upgrade is the API's, sent once the database has it, so a retry can't
repeat it and an ad blocker can't lose it. Each app gets only its own events, from its own
generated package.

**One person, two apps.** The browser makes up an anonymous ID, puts it on its events, and sends
it to the API as `x-anonymous-id`. `account_created` carries both that ID and the new user's, which
is what joins the visit to the account. See `apps/api/src/session.ts` and `apps/web/src/analytics.tsx`.

**No keys in the browser.** The browser sends its events to the API, which adds the relay's key
and passes them on (`apps/api/src/routes/browser-proxy.ts`). The vendors' keys are only on the relay.

**One trace.** A request started in the browser continues through the API to the event it sends.

## Adding an event

Say you want to know when someone deletes a task.

1. Write the spec, `specs/tasks/task_deleted/1-0-0.yaml`. `event-spec new tasks/task_deleted` starts
   one for you. ([Install the CLI](https://event-spec.io/docs/getting-started/installation).)
2. Add `tasks/task_deleted` to the app that knows it happened: `sources/api.yaml`.
3. Generate the code: `pnpm specs:generate`.
4. Send it, with the properties checked by the compiler:
   ```ts
   analytics.send(request.events.taskDeleted({ taskId: task.id }));
   ```
5. Open a pull request with all of it.

To change an event that is already in use, add a new version file next to the old one instead of
editing it. If the change is breaking, the app that sends the event stops compiling until it is
updated, and the pull request needs the `breaking-change` label.

## What CI checks

| Job | What it does |
|---|---|
| Specs | Validates the specs and compares them with the base branch, fails if the committed wrappers are out of date, and fails if either app doesn't send one of its events |
| Apps | Type-checks, tests and builds both apps. An app that sends an event the old way after a breaking change fails here |
| End to end | Runs the built apps against the real relay: a visitor signs up, hits the free limit and upgrades. Every event must arrive once, for the same person, and in one trace |

To run them yourself: `pnpm specs:validate`, `pnpm specs:audit`, `pnpm typecheck`, `pnpm test`,
`pnpm build`, then `pnpm infra:up` and `pnpm e2e`.

Dependabot needs a `PACKAGES_READ_TOKEN` secret (a token with `read:packages`) to update event-spec.
