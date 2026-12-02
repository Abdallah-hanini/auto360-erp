import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';

const script = resolve(__dirname, '../../scripts/migrate-deploy.sh');

// On Windows `sh` is usually not on PATH; Git for Windows ships it.
const sh =
  process.platform === 'win32'
    ? resolve(execFileSync('git', ['--exec-path']).toString().trim(), '../../../bin/sh.exe')
    : 'sh';

describe('scripts/migrate-deploy.sh', () => {
  let bin: string;

  beforeAll(() => {
    // A stand-in for pnpm, so no database is touched: it only reports what it was asked to run.
    bin = mkdtempSync(join(tmpdir(), 'migrate-'));
    writeFileSync(join(bin, 'pnpm'), '#!/bin/sh\necho "RAN $*"\n');
    chmodSync(join(bin, 'pnpm'), 0o755);
  });
  afterAll(() => rmSync(bin, { recursive: true, force: true }));

  const run = (vars: Record<string, string>) => {
    const env: NodeJS.ProcessEnv = { ...process.env };
    const pathKey = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH';
    env[pathKey] = `${bin}${delimiter}${env[pathKey]}`;
    delete env.VERCEL_ENV;
    delete env.DATABASE_URL;
    delete env.DIRECT_URL;
    return spawnSync(sh, [script], { env: { ...env, ...vars }, encoding: 'utf8' });
  };
  const url = 'postgresql://user:not-a-real-password@db.invalid/erp';

  it('migrates on a production build', () => {
    const r = run({ VERCEL_ENV: 'production', DIRECT_URL: url });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('RAN exec prisma migrate deploy');
    expect(r.stdout + r.stderr).not.toContain('not-a-real-password');
  });

  it('fails a production build without a database address', () => {
    const r = run({ VERCEL_ENV: 'production' });
    expect(r.status).toBe(1);
    expect(r.stdout).not.toContain('RAN');
  });

  it.each(['preview', 'development'])('does not migrate on a %s build', (VERCEL_ENV) => {
    const r = run({ VERCEL_ENV, DIRECT_URL: url });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('Skipping database migrations');
    expect(r.stdout).not.toContain('RAN');
  });

  it.each<Record<string, string>>([{}, { VERCEL_ENV: 'Production' }])(
    'fails when the environment is unclear: %o',
    (vars) => {
      const r = run({ ...vars, DIRECT_URL: url });
      expect(r.status).toBe(1);
      expect(r.stdout).not.toContain('RAN');
    },
  );
});
