import { defineConfig } from 'vitest/config';

// Bundles the API and the workspace's own packages. Dependencies from npm stay in
// node_modules, where OpenTelemetry can instrument them.
export default defineConfig({
  build: {
    ssr: true,
    target: 'node24',
    rollupOptions: { input: ['src/server.ts', 'src/telemetry.ts'] },
  },
});
