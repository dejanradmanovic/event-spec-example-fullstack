import { defineConfig } from '@playwright/test';

// Runs the built apps the way production would: the API serves the web app. Needs
// `pnpm build` and `pnpm infra:up` first.
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  use: { baseURL: 'http://127.0.0.1:3100', trace: 'retain-on-failure' },
  webServer: {
    command: 'pnpm start',
    url: 'http://127.0.0.1:3100',
    env: { PORT: '3100', DATABASE_PATH: ':memory:', WEB_ROOT: '../web/dist' },
  },
});
