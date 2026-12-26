// Runs the registry server and relay, a stand-in for Amplitude, and a trace viewer, from
// event-spec-example-infra, and publishes this repository's specs to them.
//   node scripts/infra.mjs up      starts everything and writes .env
//   node scripts/infra.mjs setup   only registers the apps and specs (CI starts the rest)
//   node scripts/infra.mjs down    stops everything
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

const REPO = 'https://github.com/dejanradmanovic/event-spec-example-infra.git';
const REF = '5c4a926e758953ff2514794780309e7b39eb1e05';
const root = join(import.meta.dirname, '..');
const infra = join(root, '.infra');
const state = join(infra, '.state');

// The server runs the same event-spec release as the packages.
const version = /"@dejanradmanovic\/event-spec-api": *(\S+)/.exec(
  readFileSync(join(root, 'pnpm-workspace.yaml'), 'utf8'),
)[1];
const env = {
  ...process.env,
  EVENT_SPEC_TAG: process.env.EVENT_SPEC_TAG ?? `v${version}`,
  PUBLISH_SCHEMAS: 'false',
  STATE_DIR: process.env.STATE_DIR ?? state,
};

const run = (command, ...args) => execFileSync(command, args, { stdio: 'inherit', env });
const compose = (...args) => run('docker', 'compose', '-f', join(infra, 'compose.yaml'), ...args);

function up() {
  if (!existsSync(infra)) run('git', 'clone', '--quiet', REPO, infra);
  run('git', '-C', infra, 'checkout', '--quiet', REF);
  compose('up', '-d', '--wait');
  setup();
  console.log('\nSent events: http://localhost:9000/_capture/requests');
  console.log('Traces:      http://localhost:16686');
}

function setup() {
  const credentials = parseEnv(readFileSync(join(env.STATE_DIR, 'credentials.env'), 'utf8'));
  env.EVENT_SPEC_ADMIN_KEY = credentials.EVENT_SPEC_ADMIN_KEY;
  run(
    'docker', 'run', '--rm',
    '--network', 'event-spec-example-infra_default',
    '-e', 'EVENT_SPEC_ADMIN_KEY',
    '-v', `${root}:/repo:ro`,
    '--entrypoint', 'sh',
    `ghcr.io/dejanradmanovic/event-spec-cli:${env.EVENT_SPEC_TAG}`,
    '/repo/infra/setup.sh',
  );
  writeFileSync(
    join(root, '.env'),
    [
      '# Written by scripts/infra.mjs for the local services.',
      `EVENT_SPEC_RELAY_URL=${credentials.EVENT_SPEC_RELAY_URL}`,
      `EVENT_SPEC_RELAY_API_KEY=${credentials.EVENT_SPEC_PUBLISHER_KEY}`,
      `OTEL_EXPORTER_OTLP_ENDPOINT=${credentials.OTEL_EXPORTER_OTLP_ENDPOINT}`,
      '',
    ].join('\n'),
  );
}

const command = { up, setup, down: () => compose('down') }[process.argv[2]];
if (!command) throw new Error('usage: node scripts/infra.mjs up|setup|down');
command();
