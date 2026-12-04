// One-command local start: services, migrations, production build, then API, worker and web.
// Pages are built beforehand, so nothing compiles while you click. For editing code use `pnpm dev`.
// Options: --skip-build (reuse the last build), --no-open (do not open the browser).
import { execSync, spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const api = path.join(root, 'apps/api');
const web = path.join(root, 'apps/web-erp');
const worker = path.join(root, 'apps/worker');
const args = new Set(process.argv.slice(2));
const SIGN_IN = 'http://localhost:3001/en/sign-in';
const children = [];

function fail(message) {
  console.error(`\n${message}`);
  stop(1);
}

function stop(code) {
  for (const c of children) {
    if (c.exitCode !== null) continue;
    if (process.platform === 'win32') {
      try {
        execSync(`taskkill /pid ${c.pid} /t /f`, { stdio: 'ignore' });
      } catch {
        // Already gone.
      }
    } else c.kill('SIGTERM');
  }
  process.exit(code);
}

const run = (title, command) => {
  console.log(`\n== ${title}`);
  execSync(command, { cwd: root, stdio: 'inherit' });
};

const inUse = (port) =>
  new Promise((resolve) => {
    const socket = net.connect({ port, host: 'localhost' });
    socket.once('connect', () => (socket.destroy(), resolve(true)));
    socket.once('error', () => resolve(false));
  });

function start(name, cwd, nodeArgs) {
  const child = spawn(process.execPath, nodeArgs, { cwd, stdio: 'inherit' });
  child.on('exit', (code) => fail(`${name} stopped (exit code ${code}).`));
  children.push(child);
}

async function waitFor(url, seconds) {
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  fail(`${url} did not answer within ${seconds} seconds.`);
}

for (const file of ['.env', 'apps/api/.env', 'apps/web-erp/.env.local'])
  if (!existsSync(path.join(root, file))) fail(`${file} is missing. See "Getting started" in README.md.`);

// This is a development convenience: it must never migrate a remote database.
const database = /^DATABASE_URL=["']?([^"'\r\n]+)/m.exec(readFileSync(path.join(api, '.env'), 'utf8'))?.[1];
const host = database ? new URL(database).hostname : '';
if (!['localhost', '127.0.0.1'].includes(host)) fail('DATABASE_URL in apps/api/.env must point to this PC.');

for (const port of [4000, 3001])
  if (await inUse(port))
    fail(`Port ${port} is in use. Stop the running servers (for example "pnpm dev") first.`);

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

try {
  run(
    'Database, Redis and sign-in server',
    'docker compose up -d --wait postgres redis-cache redis-queue keycloak',
  );
  run('Database migrations', 'pnpm db:migrate');
  if (!args.has('--skip-build'))
    run('Build', 'pnpm exec turbo run build --filter=@erp/api --filter=@erp/worker --filter=@erp/web-erp');
} catch {
  fail('Start-up failed; the step above shows why.');
}

console.log('\n== Starting (press Ctrl+C to stop)');
start('API', api, ['--enable-source-maps', 'dist/main.js']);
start('Worker', worker, ['--env-file-if-exists=.env', 'dist/main.js']);
const next = createRequire(path.join(web, 'package.json')).resolve('next/dist/bin/next');
// This PC only: demo mode needs no password.
start('Web', web, [next, 'start', '--port', '3001', '--hostname', 'localhost']);

await waitFor('http://localhost:4000/api/v1/health/live', 90);
await waitFor(SIGN_IN, 90);
console.log(`\nReady: ${SIGN_IN}`);
if (!args.has('--no-open')) {
  const open = { win32: `start "" "${SIGN_IN}"`, darwin: `open "${SIGN_IN}"` }[process.platform];
  try {
    execSync(open ?? `xdg-open "${SIGN_IN}"`, { stdio: 'ignore' });
  } catch {
    console.log('Open the address above in your browser.');
  }
}
