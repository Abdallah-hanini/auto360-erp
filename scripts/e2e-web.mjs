#!/usr/bin/env node
// Browser end-to-end test of the web ERP against real services:
// dev Keycloak (pnpm auth:up), PostgreSQL + Redis (pnpm db:up, migrated), built API and web.
//   pnpm build && pnpm db:up && pnpm db:migrate && pnpm auth:up && pnpm test:e2e-web [--screenshots <dir>]
// Uses DATABASE_URL / REDIS_* from the environment or apps/api/.env. Creates a uniquely named
// company and Keycloak user each run (synthetic data only).
import AxeBuilder from '@axe-core/playwright';
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { builtinLogin } from '../deploy/scripts/builtin-login.mjs';
import { keycloakLogin } from '../deploy/scripts/keycloak-login.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const shotsArg = process.argv.indexOf('--screenshots');
const shots = shotsArg > 0 ? resolve(process.argv[shotsArg + 1]) : undefined;
if (shots) mkdirSync(shots, { recursive: true });

const fileEnv = Object.fromEntries(
  readFileSync(join(root, 'apps/api/.env'), 'utf8')
    .split('\n')
    .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
);
const env = { ...fileEnv, ...process.env };
const KC = process.env.KEYCLOAK_URL ?? 'http://localhost:8080';
const ISSUER = `${KC}/realms/erp`;
// E2E_AUTH=builtin: the API's own sign-in (cloud deployment) instead of Keycloak.
const BUILTIN = process.env.E2E_AUTH === 'builtin';
const signIn = BUILTIN ? builtinLogin : keycloakLogin;
const atSignIn = (u) => (BUILTIN ? u.startsWith(`${WEB}/`) && u.includes('/sign-in') : u.startsWith(KC));
// E2E_WEB_PORT: another port when 3000 is taken (Keycloak mode needs a registered redirect address).
const WEB_PORT = process.env.E2E_WEB_PORT ?? '3000';
const WEB = `http://localhost:${WEB_PORT}`;
// Dates relative to today in the company's time zone (Asia/Qatar, the new-company default), so the
// suite passes in any month: postings dated today go to the current period (CUR), and the next
// month (NEXT) is the one the suite closes. Document numbers carry the year of today.
const ymd = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Qatar' }).format(d);
const TODAY = ymd(new Date());
const YEAR = TODAY.slice(0, 4);
const CUR = TODAY.slice(0, 7);
const monthEnd = (m) => {
  const [y, mo] = m.split('-').map(Number);
  return `${m}-${String(new Date(Date.UTC(y, mo, 0)).getUTCDate()).padStart(2, '0')}`;
};
const NEXT = (() => {
  const [y, mo] = CUR.split('-').map(Number);
  return new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 7);
})();
const CUR_FROM = `${CUR}-01`;
const CUR_TO = monthEnd(CUR);
const API_PORT = 4000;
const children = [];
const results = [];
const exited = new Set();
let currentPage;
let failureCount = 0;

function start(name, cwd, args, extra) {
  const child = spawn(process.execPath, args, {
    cwd: join(root, cwd),
    env: { ...env, ...extra },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', (d) => (log += d));
  child.stderr.on('data', (d) => (log += d));
  child.on('exit', (code) => {
    if (!child.stopping) {
      exited.add(name);
      console.error(`[${name}] exited with ${code}\n${log.slice(-3000)}`);
    }
  });
  child.logs = () => log;
  children.push(child);
  return child;
}

/** Takes a car in through the four-step wizard: the first car, a body wash, optionally a washer. */
async function takeIn(page, { crew = false, total = '' } = {}) {
  const form = page.getByRole('form', { name: 'New wash order' });
  await form.locator('[data-car]').first().click();
  await form.getByRole('button', { name: 'Next' }).click();
  await form.getByRole('button', { name: '4x4 small / medium' }).click();
  await form.getByRole('button', { name: /Body wash/ }).click();
  if (total) await form.locator('[data-wash-total]').getByText(total).waitFor();
  await form.getByRole('button', { name: 'Next' }).click();
  if (crew) await form.locator('[data-washer]').first().click();
  await form.getByRole('button', { name: 'Next' }).click();
  await form.getByRole('button', { name: 'Create order' }).click();
}

async function waitFor(url, status = 200, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (exited.size) throw new Error(`process exited early: ${[...exited].join(', ')}`);
    try {
      const r = await fetch(url, { redirect: 'manual' });
      if (r.status === status) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`${url} not ready`);
}

async function check(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ✓ ${name}`);
  } catch (err) {
    results.push({ name, ok: false });
    console.log(`  ✗ ${name}\n      ${String(err.message).split('\n').slice(0, 4).join('\n      ')}`);
    if (currentPage) {
      console.log(`      at ${currentPage.url()}`);
      if (shots)
        await currentPage
          .screenshot({ path: join(shots, `failure-${++failureCount}.png`), fullPage: true })
          .catch(() => {});
    }
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function kc(...args) {
  const r = spawnSync('docker', ['compose', 'exec', '-T', 'keycloak', ...args], {
    cwd: root,
    encoding: 'utf8',
  });
  if (r.status !== 0) throw new Error(`keycloak exec failed: ${r.stderr}`);
  return `${r.stdout}${r.stderr}`;
}

/** Keycloak account (realm script) + ERP platform administrator (bootstrap CLI). */
function keycloakOwner(username) {
  const out = kc(
    'bash',
    '/erp-scripts/bootstrap-admin.sh',
    username,
    `${username}@shop.invalid`,
    'E2E',
    'Owner',
  );
  const userId = out.match(/USER_ID=(\S+)/)?.[1];
  const tempPassword = out.match(/TEMP_PASSWORD=(\S+)/)?.[1];
  assert(userId && tempPassword, out);
  const cli = spawnSync(
    process.execPath,
    [
      'dist/cli/bootstrap-admin.js',
      '--issuer',
      ISSUER,
      '--subject',
      userId,
      '--email',
      `${username}@shop.invalid`,
      '--name',
      'E2E Owner',
    ],
    { cwd: join(root, 'apps/api'), env, encoding: 'utf8' },
  );
  assert(cli.status === 0, cli.stderr);
  return { tempPassword };
}

/** Built-in sign-in: the one-time setup endpoint creates the first owner. */
async function builtinOwner(username, token) {
  const r = await fetch(`http://localhost:${API_PORT}/api/v1/auth/setup`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      token,
      username,
      email: `${username}@shop.invalid`,
      firstName: 'E2E',
      lastName: 'Owner',
    }),
  });
  const body = await r.json();
  assert(r.status === 201, `setup: HTTP ${r.status} ${JSON.stringify(body)}`);
  return { tempPassword: body.temporaryPassword };
}

async function main() {
  const sessionSecret = randomBytes(32).toString('base64url');
  const setupToken = randomBytes(24).toString('base64url');
  const apiAuth = BUILTIN
    ? {
        AUTH_MODE: 'builtin',
        AUTH_SECRET: randomBytes(32).toString('base64url'),
        AUTH_SETUP_TOKEN: setupToken,
      }
    : {
        OIDC_ISSUER: ISSUER,
        OIDC_AUDIENCE: 'erp-api',
        OIDC_JWKS_URL: `${ISSUER}/protocol/openid-connect/certs`,
        // Staff onboarding uses the least-privilege erp-api-admin service client (pnpm auth:up).
        KEYCLOAK_ADMIN_BASE_URL: KC,
        KEYCLOAK_REALM: 'erp',
        KEYCLOAK_ADMIN_CLIENT_SECRET:
          process.env.ERP_API_ADMIN_CLIENT_SECRET ?? 'erp_api_admin_local_dev_only',
      };
  start('api', 'apps/api', ['dist/main.js'], {
    API_PORT: String(API_PORT),
    LOG_LEVEL: process.env.E2E_API_LOG_LEVEL ?? 'warn',
    NODE_ENV: 'development',
    API_CORS_ORIGINS: WEB,
    // The checks change data and look at the alerts straight away; the 30-second reuse would hide it.
    ALERTS_CACHE_SECONDS: '0',
    ...apiAuth,
  });
  const nextBin = createRequire(join(root, 'apps/web-erp/package.json')).resolve('next/dist/bin/next');
  start('web', 'apps/web-erp', [nextBin, 'start', '--port', WEB_PORT], {
    API_INTERNAL_URL: `http://localhost:${API_PORT}`,
    WEB_PUBLIC_URL: WEB,
    ...(BUILTIN
      ? { AUTH_MODE: 'builtin' }
      : {
          OIDC_ISSUER: ISSUER,
          OIDC_CLIENT_ID: 'erp-web',
          OIDC_CLIENT_SECRET: process.env.ERP_WEB_CLIENT_SECRET ?? 'erp_web_local_dev_only',
        }),
    WEB_SESSION_SECRET: sessionSecret,
    NODE_ENV: 'production',
  });
  await waitFor(`http://localhost:${API_PORT}/api/v1/health/live`);
  await waitFor(`${WEB}/healthz`);
  if (!BUILTIN) await waitFor(`${ISSUER}/.well-known/openid-configuration`);

  // Provision a platform administrator exactly as an operator would.
  const username = `e2e-${Date.now()}`;
  const { tempPassword } = BUILTIN ? await builtinOwner(username, setupToken) : keycloakOwner(username);

  const { chromium } = createRequire(join(root, 'package.json'))('playwright');
  const browser = await chromium.launch();
  const context = await browser.newContext({ locale: 'en-GB', viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  currentPage = page;
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(`${page.url()} → ${e.message}`));
  // E2E_DIAG_DIR: on a hydration error (#418/#423/#425) save the server HTML of the page and the
  // DOM after hydration, to find the text that differs (React's production build does not say).
  const diagDir = process.env.E2E_DIAG_DIR;
  // The body is read asynchronously: keep the promise so the error handler waits for this page's
  // HTML instead of taking the previous page's.
  let lastDoc = { url: '', html: Promise.resolve('') };
  if (diagDir) {
    page.on('response', (r) => {
      if (r.request().resourceType() === 'document' && r.ok())
        lastDoc = { url: r.url(), html: r.text().catch(() => '') };
    });
    page.on('pageerror', async (e) => {
      if (!/#41[89]|#42[35]/.test(e.message)) return;
      const n = Date.now();
      const { writeFile, mkdir } = await import('node:fs/promises');
      await mkdir(diagDir, { recursive: true });
      await writeFile(join(diagDir, `${n}-ssr.html`), `<!-- ${lastDoc.url} -->\n${await lastDoc.html}`);
      await writeFile(
        join(diagDir, `${n}-dom.html`),
        `<!-- ${page.url()} -->\n${await page.content().catch(() => '')}`,
      );
      await writeFile(join(diagDir, `${n}-error.txt`), `${page.url()}\n${e.message}\n${e.stack ?? ''}`);
    });
  }
  // Hydration mismatches: keep React's console explanation with the page error (full text in dev).
  page.on('console', (m) => {
    if (m.type() === 'error' && /hydrat|did not match|418/i.test(m.text()))
      console.error(`[console] ${page.url()} → ${m.text().slice(0, 4000)}`);
  });
  const shot = async (name) => shots && page.screenshot({ path: join(shots, `${name}.png`), fullPage: true });
  let companyId = '';
  let journalId = '';
  const code = `E2E${randomBytes(3).toString('hex').toUpperCase()}`;

  try {
    await check('Protected pages redirect to sign-in', async () => {
      await page.goto(`${WEB}/en/c/00000000-0000-4000-8000-000000000000/journals`);
      if (BUILTIN) {
        const u = new URL(page.url());
        assert(u.pathname === '/en/sign-in', page.url());
        assert(
          u.searchParams.get('returnTo') === '/en/c/00000000-0000-4000-8000-000000000000/journals',
          page.url(),
        );
        return;
      }
      assert(page.url().startsWith(`${ISSUER}/protocol/openid-connect/auth`), page.url());
      const u = new URL(page.url());
      assert(u.searchParams.get('code_challenge_method') === 'S256', 'PKCE missing');
      assert(
        u.searchParams.get('redirect_uri') === `${WEB}/session/callback`,
        u.searchParams.get('redirect_uri'),
      );
    });

    // Kept from the first sign-in so "Switch user" can sign the owner back in later.
    let ownerPassword = '';
    let ownerTotp = '';
    await check('Sign in from the home page (password change + authenticator enrolment)', async () => {
      await page.goto(`${WEB}/en`);
      await Promise.all([
        page.waitForURL((u) => atSignIn(u.toString())),
        page.getByRole('link', { name: 'Sign in' }).first().click(),
      ]);
      const { completed, newPassword, totpSecret } = await signIn(page, {
        username,
        password: tempPassword,
        done: (u) => u.startsWith(`${WEB}/en`),
      });
      ownerPassword = newPassword;
      ownerTotp = totpSecret;
      assert(completed.password && completed.totp, JSON.stringify(completed));
      await page.getByRole('heading', { name: 'Choose a company' }).waitFor();
      // The signed-in user is named in the profile button's accessible label.
      await page.getByRole('button', { name: 'Profile and settings: E2E Owner' }).waitFor();
    });

    await check('Session cookie is httpOnly and not readable by page scripts', async () => {
      const cookies = await context.cookies(WEB);
      const session = cookies.filter((c) => c.name.startsWith('erp_session.'));
      assert(session.length >= 1, 'no session cookie');
      assert(
        session.every((c) => c.httpOnly && c.sameSite === 'Lax'),
        JSON.stringify(session.map((c) => [c.name, c.httpOnly, c.sameSite])),
      );
      const visible = await page.evaluate(() => document.cookie);
      assert(!visible.includes('erp_session'), 'session cookie visible to JavaScript');
      assert(!cookies.some((c) => c.name === 'erp_login'), 'login state cookie left behind');
    });

    await check('Create a company (platform administrator)', async () => {
      await page.getByRole('link', { name: 'New company' }).click();
      await page.getByLabel('Code').fill(code);
      await page.getByLabel('Legal name (English)').fill(`${code} Auto Parts W.L.L.`);
      await page.getByLabel('Legal name (Arabic) (optional)').fill('شركة قطع غيار تجريبية');
      await Promise.all([
        page.waitForURL(/\/en\/c\/[0-9a-f-]{36}$/),
        page.getByRole('button', { name: 'Create company' }).click(),
      ]);
      companyId = page.url().split('/c/')[1];
      // The company opens on the executive dashboard (WEB-001).
      await page.getByRole('heading', { name: 'Executive overview' }).waitFor();
      await page.getByRole('navigation', { name: 'Main navigation' }).waitFor();
    });

    const base = () => `${WEB}/en/c/${companyId}`;
    const addAccount = async (accCode, name, type, kind, parentLabel) => {
      await page.getByLabel('Code').fill(accCode);
      await page.getByLabel('Name', { exact: true }).fill(name);
      await page.getByLabel('Type').selectOption(type);
      await page.getByLabel('Kind').selectOption(kind);
      if (parentLabel)
        await page.getByLabel('Parent account (optional)').selectOption({ label: parentLabel });
      await Promise.all([
        page.waitForLoadState('networkidle'),
        page.getByRole('button', { name: 'Create' }).click(),
      ]);
    };

    await check('Build a chart of accounts with a header and posting accounts', async () => {
      await page.goto(`${base()}/accounts`);
      await page.getByText('No accounts yet').waitFor();
      await addAccount('1', 'Assets', 'asset', 'header');
      await page.getByRole('cell', { name: 'Assets' }).waitFor();
      await addAccount('1100', 'Cash', 'asset', 'posting', '1 — Assets');
      await page.getByRole('cell', { name: 'Cash' }).waitFor();
      await addAccount('3100', 'Owner capital', 'equity', 'posting');
      await page.getByRole('cell', { name: 'Owner capital' }).waitFor();
      await shot('accounts-en');
    });

    await check('Duplicate account code shows the server error next to the form', async () => {
      await addAccount('1100', 'Cash again', 'asset', 'posting');
      // Scoped to forms: Next.js adds an empty route announcer with role=alert to every page.
      const alert = page.locator('form [role=alert]');
      await alert.waitFor();
      assert(/already exists/.test(await alert.innerText()), await alert.innerText());
    });

    await check('Create fiscal periods', async () => {
      await page.goto(`${base()}/periods`);
      for (const [name, s, e] of [
        [CUR, CUR_FROM, CUR_TO],
        [NEXT, `${NEXT}-01`, monthEnd(NEXT)],
      ]) {
        await page.getByLabel('Name').fill(name);
        await page.getByLabel('Start date').fill(s);
        await page.getByLabel('End date').fill(e);
        await Promise.all([
          page.waitForLoadState('networkidle'),
          page.getByRole('button', { name: 'Create' }).click(),
        ]);
        await page.getByRole('heading', { name }).waitFor();
      }
    });

    const fillJournal = async (debit, credit, date) => {
      await page.goto(`${base()}/journals/new`);
      if (date) await page.getByLabel('Posting date').fill(date);
      await page.getByLabel('Description', { exact: true }).fill('Owner capital injection (synthetic)');
      await page.locator('#je-acc-1').selectOption({ label: '1100 — Cash' });
      await page.locator('#je-dr-1').fill(debit);
      await page.locator('#je-acc-2').selectOption({ label: '3100 — Owner capital' });
      await page.locator('#je-cr-2').fill(credit);
    };

    await check(
      'Journal form shows exact running totals and the server rejects an unbalanced entry',
      async () => {
        await fillJournal('100.10', '100.00');
        const status = await page.locator('[aria-live=polite]').innerText();
        assert(/Not balanced/.test(status) && /0\.10/.test(status), status);
        await page.getByRole('button', { name: 'Post journal' }).click();
        // Scoped to forms: Next.js adds an empty route announcer with role=alert to every page.
        const alert = page.locator('form [role=alert]');
        await alert.waitFor();
        assert(/not balanced/i.test(await alert.innerText()), await alert.innerText());
        assert(page.url().endsWith('/journals/new'), 'navigated away after an error');
      },
    );

    await check('Post a balanced journal and open its detail', async () => {
      await page.locator('#je-cr-2').fill('100.10');
      assert(/Balanced/.test(await page.locator('[aria-live=polite]').innerText()), 'not balanced');
      await shot('journal-new-en');
      await Promise.all([
        page.waitForURL(/\/journals\/[0-9a-f-]{36}$/),
        page.getByRole('button', { name: 'Post journal' }).click(),
      ]);
      journalId = page.url().split('/journals/')[1];
      await page.getByRole('heading', { name: new RegExp(`JV-${YEAR}-000001`) }).waitFor();
      const totals = await page.locator('tfoot').innerText();
      assert(/100\.10/.test(totals), totals);
      await shot('journal-detail-en');
    });

    await check('Reverse the journal; the original links to its reversal', async () => {
      await page.getByLabel('Reason').fill('Entered against the wrong account');
      // Server-action redirects navigate client-side; wait for the new journal instead of a page load.
      await page.getByRole('button', { name: 'Reverse journal' }).click();
      await page.getByRole('heading', { name: new RegExp(`JV-${YEAR}-000002`) }).waitFor();
      await page.getByText('Reversal of', { exact: true }).waitFor();
      await page.goto(`${base()}/journals/${journalId}`);
      await page.getByText('Reversed by').waitFor();
      assert(
        (await page.getByRole('button', { name: 'Reverse journal' }).count()) === 0,
        'reverse offered twice',
      );
    });

    await check('Journal list shows both entries', async () => {
      await page.goto(`${base()}/journals`);
      await page.getByRole('link', { name: `JV-${YEAR}-000001` }).waitFor();
      await page.getByRole('link', { name: `JV-${YEAR}-000002` }).waitFor();
    });

    await check('Close a period; posting into it is then refused with a clear message', async () => {
      // Next month is closed (not the current one), so invoices dated today can still post.
      await page.goto(`${base()}/periods`);
      const item = page.locator('li', { has: page.getByRole('heading', { name: NEXT }) });
      await item.getByText('Close period').first().click();
      await item.getByLabel('Reason').fill('Month end');
      await Promise.all([
        page.waitForLoadState('networkidle'),
        item.getByRole('button', { name: 'Close period' }).click(),
      ]);
      await page
        .locator('li', { has: page.getByRole('heading', { name: NEXT }) })
        .getByText('Closed', { exact: true })
        .waitFor();
      await fillJournal('5.00', '5.00', `${NEXT}-20`);
      await page.getByRole('button', { name: 'Post journal' }).click();
      // Scoped to forms: Next.js adds an empty route announcer with role=alert to every page.
      const alert = page.locator('form [role=alert]');
      await alert.waitFor();
      assert(/closed/i.test(await alert.innerText()), await alert.innerText());
    });

    await check('Branches: add and list', async () => {
      await page.goto(`${base()}/branches`);
      await page.getByLabel('Code').fill('DOH');
      await page.getByLabel('Name', { exact: true }).fill('Doha workshop');
      await page.getByLabel('Arabic name (optional)').fill('ورشة الدوحة');
      await Promise.all([
        page.waitForLoadState('networkidle'),
        page.getByRole('button', { name: 'Create' }).click(),
      ]);
      await page.getByRole('cell', { name: 'Doha workshop' }).waitFor();
    });

    await check('Audit trail lists the actions with the reason', async () => {
      await page.goto(`${base()}/audit`);
      for (const action of [
        'accounting.journal.post',
        'accounting.journal.reverse',
        'accounting.period.close',
        'org.company.create',
      ]) {
        await page.getByText(action, { exact: true }).first().waitFor();
      }
      await page.getByRole('cell', { name: 'Month end' }).waitFor();
    });

    await check('Executive dashboard shows ledger-based KPIs and exceptions', async () => {
      await page.goto(`${base()}?from=${CUR}&to=${CUR}`);
      await page.getByRole('heading', { name: 'Executive overview' }).waitFor();
      const kpis = await page.getByRole('region', { name: 'Executive overview' }).innerText();
      // November holds a capital injection (cash vs equity) and its reversal: no P&L effect.
      assert(/Revenue[\s\S]*0\.00/.test(kpis), kpis);
      assert(/Journals posted\s*2/.test(kpis), kpis);
      const exceptions = await page.locator('#exceptions-title').locator('xpath=../..').innerText();
      assert(/No account is marked as cash or bank/.test(exceptions), exceptions);
      assert(/Journal reversed in this period/.test(exceptions), exceptions);
      await page.getByText('Show data as a table').click();
      await page.getByRole('rowheader', { name: CUR }).waitFor();
      await shot('dashboard-en');
    });

    const nov = `from=${CUR_FROM}&to=${CUR_TO}`;
    await check('Trial balance: chart order, header roll-up, balanced totals, period result', async () => {
      await page.goto(`${base()}/trial-balance?${nov}`);
      await page.getByRole('heading', { name: 'Trial balance' }).waitFor();
      await page.getByText('Balanced: total debits equal total credits').waitFor();
      const rows = await page.locator('tbody tr').allInnerTexts();
      // Header "1 Assets" first, then its child "1100 Cash", then "3100 Owner capital".
      assert(
        /^1\s*Assets/.test(rows[0]) && /1100\s*Cash/.test(rows[1]) && /3100/.test(rows[2]),
        rows.join(' | '),
      );
      assert(/100\.10[\s\S]*100\.10/.test(rows[0]), `header roll-up: ${rows[0]}`);
      const foot = await page.locator('tfoot').innerText();
      assert((foot.match(/200\.20/g) ?? []).length === 2, foot);
      assert((await page.getByTestId('period-result').innerText()).includes('0.00'), 'period result');
      await shot('trial-balance-en');
      // Print → Save as PDF: no menu, header, filters or export controls; the report stays.
      await page.emulateMedia({ media: 'print' });
      assert(
        !(await page.getByRole('navigation', { name: 'Main navigation' }).first().isVisible()),
        'sidebar printed',
      );
      assert(!(await page.getByRole('form', { name: 'Report filters' }).isVisible()), 'filters printed');
      assert(
        !(await page.getByRole('button', { name: 'Export', exact: true }).isVisible()),
        'export control printed',
      );
      assert(await page.getByRole('table').isVisible(), 'report not printed');
      assert(await page.locator('main > p.print\\:block').isVisible(), 'company name not printed');
      if (shots)
        await page.pdf({ path: join(shots, 'trial-balance-en.pdf'), format: 'A4', printBackground: true });
      await page.emulateMedia({ media: 'screen' });
    });

    await check('Drill down: trial balance → general ledger → journal', async () => {
      await Promise.all([
        page.waitForURL(new RegExp(`/ledger\\?account=[0-9a-f-]{36}&from=${CUR_FROM}&to=${CUR_TO}$`)),
        page.getByRole('link', { name: 'Open the general ledger for 1100 Cash' }).click(),
      ]);
      await page.getByRole('heading', { name: '1100 — Cash' }).waitFor();
      // After in-app navigation the header must follow the URL (layouts are not re-rendered).
      const crumb = page.getByRole('navigation', { name: 'Breadcrumb' }).locator('[aria-current=page]');
      assert((await crumb.innerText()) === 'General ledger', `breadcrumb: ${await crumb.innerText()}`);
      const ar = await page.getByRole('link', { name: 'العربية' }).getAttribute('href');
      assert(/^\/ar\/c\/[0-9a-f-]{36}\/ledger\?account=/.test(ar), `language switch: ${ar}`);
      const lines = await page.locator('tbody tr').allInnerTexts();
      assert(/Opening balance[\s\S]*0\.00/.test(lines[0]), lines[0]);
      assert(
        new RegExp(`JV-${YEAR}-000001[\\s\\S]*100\\.10[\\s\\S]*100\\.10\\s*Dr`).test(lines[1]),
        lines[1],
      );
      assert(
        new RegExp(`JV-${YEAR}-000002[\\s\\S]*100\\.10[\\s\\S]*0\\.00$`).test(lines[2].trim()),
        lines[2],
      );
      assert(/Closing balance\s*0\.00/.test(await page.locator('tfoot').innerText()), 'closing');
      await shot('general-ledger-en');
      await Promise.all([
        page.waitForURL(/\/journals\/[0-9a-f-]{36}$/),
        page.getByRole('link', { name: `JV-${YEAR}-000001` }).click(),
      ]);
      await page.getByRole('heading', { name: new RegExp(`JV-${YEAR}-000001`) }).waitFor();
    });

    await check(
      'General ledger without an account asks for one; header accounts are not offered',
      async () => {
        await page.goto(`${base()}/ledger`);
        await page.getByText('Choose an account, or open one from the trial balance.').waitFor();
        const options = await page.locator('#f-account option').allInnerTexts();
        assert(!options.some((o) => /^1 — /.test(o)), `header offered: ${options}`);
        await page.locator('#f-account').selectOption({ label: '3100 — Owner capital' });
        await page.getByLabel('From', { exact: true }).fill(CUR_FROM);
        await page.getByLabel('To', { exact: true }).fill(CUR_TO);
        await Promise.all([page.waitForURL(/account=/), page.getByRole('button', { name: 'Apply' }).click()]);
        await page.getByRole('heading', { name: '3100 — Owner capital' }).waitFor();
        assert(/100\.10\s*Cr/.test(await page.locator('tbody').innerText()), 'credit balance not shown');
      },
    );

    await check(
      'Global search: "/" focuses the header box; results grouped by type link to records',
      async () => {
        await page.goto(base());
        await page.locator('main').click({ position: { x: 5, y: 5 } });
        await page.keyboard.press('/');
        assert(
          await page.locator('#global-search').evaluate((el) => el === document.activeElement),
          'not focused',
        );
        await page.keyboard.type('cash');
        await Promise.all([page.waitForURL(/\/search\?q=cash$/), page.keyboard.press('Enter')]);
        await page.getByRole('heading', { name: 'Results for “cash”' }).waitFor();
        const crumb = page.getByRole('navigation', { name: 'Breadcrumb' }).locator('[aria-current=page]');
        assert((await crumb.innerText()) === 'Search', `breadcrumb: ${await crumb.innerText()}`);
        const accounts = page.locator('#results-account-title').locator('xpath=../..');
        const link = accounts.getByRole('link', { name: /1100\s*Cash/ });
        assert(
          /\/ledger\?account=/.test(await link.getAttribute('href')),
          'account does not open its ledger',
        );
        await shot('search-en');
        await page.locator('#search-q').fill(`JV-${YEAR}-000002`);
        await Promise.all([
          page.waitForURL(new RegExp(`q=JV-${YEAR}-000002`)),
          page.getByRole('button', { name: 'Search', exact: true }).click(),
        ]);
        const journals = page.locator('#results-journal-title').locator('xpath=../..');
        await journals.getByText('Reversal', { exact: true }).waitFor();
        await Promise.all([
          page.waitForURL(/\/journals\/[0-9a-f-]{36}$/),
          journals.getByRole('link').first().click(),
        ]);
        await page.getByRole('heading', { name: new RegExp(`JV-${YEAR}-000002`) }).waitFor();
      },
    );

    await check(
      'Global search tolerates Arabic spelling variants and says when nothing matches',
      async () => {
        // The branch is named "ورشة الدوحة"; searching with ه instead of ة still finds it.
        await page.goto(`${base()}/search?q=${encodeURIComponent('ورشه')}`);
        await page
          .locator('#results-branch-title')
          .locator('xpath=../..')
          .getByText('DOH', { exact: true })
          .waitFor();
        await page.goto(`${base()}/search?q=zzqx`);
        await page.getByText('Nothing matches “zzqx”.').waitFor();
      },
    );

    const waitReady = async () => {
      // The export centre refreshes itself until the newest export is ready.
      const row = page.locator('tbody tr').first();
      await row.getByText('Ready', { exact: true }).waitFor({ timeout: 30000 });
      return row;
    };
    await check(
      'Export centre: Excel export of the trial balance from its page, downloaded and equal to the screen',
      async () => {
        await page.goto(`${base()}/trial-balance?${nov}`);
        await page.locator('#x-format').selectOption('xlsx');
        await Promise.all([
          page.waitForURL(/\/exports\?new=[0-9a-f-]{36}$/),
          page.getByRole('button', { name: 'Export', exact: true }).click(),
        ]);
        const row = await waitReady();
        const [download] = await Promise.all([
          page.waitForEvent('download'),
          row.getByRole('link', { name: /^Download/ }).click(),
        ]);
        assert(
          new RegExp(`^trial-balance_.+_${CUR_FROM}_${CUR_TO}\\.xlsx$`).test(download.suggestedFilename()),
          download.suggestedFilename(),
        );
        const file = await download.path();
        const ExcelJS = createRequire(join(root, 'apps/api/package.json'))('exceljs');
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.readFile(file);
        const ws = wb.getWorksheet('Trial balance');
        const last = ws.getRow(ws.rowCount);
        assert(
          last.getCell(2).value === 'Totals' &&
            last.getCell(7).value === 200.2 &&
            last.getCell(8).value === 200.2,
          JSON.stringify(last.values),
        );
        assert(wb.getWorksheet('About').getCell('B1').value === 'Trial balance', 'About sheet');
        await shot('export-centre-en');
      },
    );

    await check('Export centre: Arabic CSV of journal lines; the download is audited', async () => {
      await page.goto(`${base()}/exports`);
      await page.locator('#e-kind').selectOption('journal_lines');
      await page.locator('#e-from').fill(CUR_FROM);
      await page.locator('#e-to').fill(CUR_TO);
      await page.locator('#e-format').selectOption('csv');
      await page.locator('#e-lang').selectOption('ar');
      await Promise.all([
        page.waitForURL(/\/exports\?new=/),
        page.getByRole('button', { name: 'Request export' }).click(),
      ]);
      const row = await waitReady();
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        row.getByRole('link', { name: /^Download/ }).click(),
      ]);
      const { readFileSync } = await import('node:fs');
      const buf = readFileSync(await download.path());
      assert(buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf, 'no UTF-8 BOM');
      const text = buf.subarray(3).toString('utf8');
      assert(text.startsWith('التاريخ,القيد,السطر'), text.slice(0, 60));
      assert(new RegExp(`JV-${YEAR}-000001,1,`).test(text) && /الإجماليات,,200\.20,200\.20/.test(text), text);
      await page.goto(`${base()}/audit`);
      await page.getByText('export.download', { exact: true }).first().waitFor();
    });

    const bell = () => page.getByTestId('notification-bell');
    const bellLabel = async (pattern) => {
      // Events are delivered by the dispatcher within seconds; the bell refreshes on navigation.
      for (let i = 0; i < 40; i++) {
        await page.goto(`${base()}/journals`);
        // The bell fetches its count after the page loads: read it once that request has settled.
        await page.waitForLoadState('networkidle');
        const label = (await bell().getAttribute('aria-label')) ?? '';
        if (pattern.test(label)) return label;
        await page.waitForTimeout(500);
      }
      throw new Error(`bell label never matched ${pattern}: ${await bell().getAttribute('aria-label')}`);
    };
    await check(
      'Notifications: finished exports reach the bell and inbox; open and mark all as read',
      async () => {
        await bellLabel(/^Notifications: 2 unread$/);
        await bell().click();
        await page.waitForURL(`${base()}/notifications`);
        const crumb = page.getByRole('navigation', { name: 'Breadcrumb' }).locator('[aria-current=page]');
        assert((await crumb.innerText()) === 'Notifications', 'breadcrumb');
        const items = page.locator('li[data-notification=export_ready]');
        assert((await items.count()) === 2, `items: ${await items.count()}`);
        assert(
          /Your export “(Journal lines|Trial balance)” is ready to download \(.+\.(csv|xlsx)\)\./.test(
            await items.first().innerText(),
          ),
          await items.first().innerText(),
        );
        await shot('notifications-en');
        await Promise.all([
          page.waitForURL(`${base()}/exports`),
          items.first().getByRole('button', { name: 'Open' }).click(),
        ]);
        await bellLabel(/^Notifications: 1 unread$/);
        await page.goto(`${base()}/notifications`);
        await page.getByRole('button', { name: 'Mark all as read' }).click();
        await page.waitForFunction(
          () =>
            document.querySelector('[data-testid=notification-bell]')?.getAttribute('aria-label') ===
            'Notifications',
        );
        await page.getByRole('link', { name: 'Unread' }).click();
        await page.getByText('Nothing unread.').waitFor();
      },
    );

    let jobUrl = '';
    await check(
      'Workshop: customer and vehicle, check-in with tasks, authorise, assign, work, send to QC',
      async () => {
        await page.goto(`${base()}/customers`);
        await page.locator('#cust-name').fill('Khalid Al-Marri');
        await page.locator('#cust-nameAr').fill('خالد المري');
        await page.locator('#cust-phone').fill('+974 5555 0101');
        await Promise.all([
          page.waitForURL(/\/customers\/[0-9a-f-]{36}$/),
          page.getByRole('button', { name: 'New customer' }).click(),
        ]);
        await page.locator('#veh-plate').fill('123  456');
        await page.locator('#veh-make').fill('Toyota');
        await page.locator('#veh-model').fill('Land Cruiser');
        await page.locator('#veh-year').fill('2019');
        await Promise.all([
          page.waitForURL(/\/vehicles\/[0-9a-f-]{36}$/),
          page.getByRole('button', { name: 'Add vehicle' }).click(),
        ]);
        await page.getByRole('heading', { name: '123 456' }).waitFor(); // plate normalised by the server
        await Promise.all([
          page.waitForURL(/\/jobs\/new\?vehicle=/),
          page.getByRole('link', { name: 'Check in (new job card)' }).click(),
        ]);
        await page.locator('#job-odometer').fill('120500');
        await page.locator('#job-complaint').fill('Brakes squeal when cold');
        await page.locator('input[name=taskDescription]').first().fill('Replace front brake pads');
        await page.locator('input[name=taskHours]').first().fill('1.5');
        await page.getByRole('button', { name: 'Add task' }).click();
        await page.locator('input[name=taskDescription]').nth(1).fill('Road test');
        await page.locator('input[name=taskHours]').nth(1).fill('0.5');
        await Promise.all([
          page.waitForURL(/\/jobs\/[0-9a-f-]{36}$/),
          page.getByRole('button', { name: 'Open job card' }).click(),
        ]);
        jobUrl = page.url();
        await page.getByRole('heading', { name: `JC-${YEAR}-000001` }).waitFor();
        await page.locator('main').getByText('Draft', { exact: true }).first().waitFor();
        assert((await page.locator('tfoot').innerText()).includes('2.00'), 'estimated total');
        const step = async (name) => {
          await page.getByRole('button', { name, exact: true }).first().click();
          await page.waitForLoadState('networkidle');
        };
        // Check-in inspection (required before authorisation) and a photo.
        const insp = page.getByRole('form', { name: 'Check-in inspection' });
        await insp.getByRole('radiogroup', { name: 'Body and paint' }).getByLabel('Needs attention').check();
        await insp.getByLabel('Note: Body and paint').fill('Scratch on rear bumper');
        await insp.getByRole('button', { name: 'Save inspection' }).click();
        await page.getByText('Recorded by: E2E Owner').waitFor();
        const sharp = createRequire(join(root, 'apps/api/package.json'))('sharp');
        const png = await sharp({ create: { width: 800, height: 600, channels: 3, background: '#cc4422' } })
          .png()
          .toBuffer();
        const photos = page.getByRole('form', { name: 'Add photos' });
        await photos
          .getByLabel(/^Photos \(up to 5/)
          .setInputFiles({ name: 'rear.png', mimeType: 'image/png', buffer: png });
        await photos.getByLabel('Area').selectOption('rear');
        await photos.getByLabel(/^Caption/).fill('Scratch on bumper');
        await photos.getByRole('button', { name: 'Add photos' }).click();
        const img = page.getByRole('img', { name: 'Rear: Scratch on bumper' });
        await img.waitFor();
        await page.waitForFunction(() => {
          const el = document.querySelector('li[data-photo=rear] img');
          return el instanceof HTMLImageElement && el.complete && el.naturalWidth === 320;
        });
        await step('Record authorisation');
        await page.locator('main').getByText('Approved', { exact: true }).first().waitFor();
        // After authorisation the inspection is read-only evidence and photos cannot be removed.
        assert(
          (await page.getByRole('form', { name: 'Check-in inspection' }).count()) === 0,
          'inspection still editable',
        );
        assert(
          /Needs attention\s*Scratch on rear bumper/.test(
            await page.locator('[data-inspection=body]').innerText(),
          ),
          'inspection summary',
        );
        assert(
          (await page.locator('li[data-photo=rear]').getByRole('button', { name: 'Remove' }).count()) === 0,
          'remove offered',
        );
        await page.getByRole('form', { name: 'Add photos' }).waitFor(); // adding is still possible
        for (const n of [1, 2]) {
          await page.getByLabel(`Technician ${n}`).selectOption({ label: 'E2E Owner' });
          await page
            .getByRole('form', { name: `Assign ${n}` })
            .getByRole('button', { name: 'Assign' })
            .click();
          await page.waitForLoadState('networkidle');
          // Wait for the server's confirmation (a timeline entry) before the next step.
          await page
            .locator('#timeline-title')
            .locator('xpath=../..')
            .getByText('Technician assigned')
            .nth(n - 1)
            .waitFor();
        }
        await page.locator('main').getByText('Assigned', { exact: true }).first().waitFor();
        await step('Start work');
        // Labour time: clock on to task 1 (one task at a time), see it on the board, clock off there.
        await page
          .getByRole('form', { name: 'Clock on 1' })
          .getByRole('button', { name: 'Clock on' })
          .click();
        await page.getByRole('form', { name: 'Clock off 1' }).waitFor();
        await page
          .locator('tr[data-task="1"]')
          .getByText(/E2E Owner · since/)
          .waitFor();
        assert(
          (await page.getByRole('form', { name: 'Clock on 2' }).count()) === 0,
          'second clock-on offered',
        );
        await page.goto(`${base()}/jobs`);
        const banner = page.getByRole('status', { name: 'Working now' });
        await banner.getByText(`JC-${YEAR}-000001`).waitFor();
        await shot('labour-banner-en');
        await page.waitForTimeout(1500); // some real work time, so the entry is never rounded to nothing
        await banner.getByRole('button', { name: 'Clock off' }).click();
        await banner.waitFor({ state: 'detached' });
        await page.goto(jobUrl);
        const labour = page.locator('section[aria-labelledby=labour-title]');
        assert((await labour.locator('tr[data-entry]').count()) === 1, 'one time entry');
        await labour.getByText('Clocked', { exact: true }).waitFor();
        // A manager cannot enter time for themselves (no self-approval): the owner is the only
        // technician here, so there is nobody to enter missed time for.
        assert(
          (await page.getByRole('form', { name: 'Enter missed time' }).count()) === 0,
          'own time offered',
        );
        // Additional work found during the job: proposed, the QC waits, the customer approves.
        await page
          .locator('#additions-title')
          .locator('xpath=../..')
          .getByText('Propose additional work')
          .first()
          .click();
        const propose = page.getByRole('form', { name: 'Propose additional work' });
        await propose.getByLabel('What was found').fill('Rear brake pads worn to 2 mm');
        await propose.getByLabel('Task 1', { exact: true }).fill('Replace rear brake pads');
        await propose.getByLabel('Estimated hours 1', { exact: true }).fill('1');
        await propose.getByRole('button', { name: 'Propose additional work' }).click();
        const add1 = page.locator('article[data-addition="1"]');
        await add1.getByText('Waiting for the customer', { exact: true }).waitFor();
        await page.getByText('the quality check waits for it').waitFor();
        await shot('additional-work-proposed-en');
        const decide = page.getByRole('form', { name: 'Record the customer’s decision 1' });
        await decide.getByLabel('Authorised by').fill('Khalid Al-Marri');
        await decide.getByRole('button', { name: 'Save decision' }).click();
        await add1.getByText('Approved', { exact: true }).waitFor();
        await page.locator('tr[data-task="3"]').getByText('(from additional work 1)').waitFor();
        assert(
          (await page.locator('tfoot').first().innerText()).includes('3.00'),
          'estimate includes the addition',
        );
        for (const n of [1, 2, 3]) {
          await page
            .getByRole('form', { name: `Mark done ${n}` })
            .getByRole('button', { name: 'Mark done' })
            .click();
          await page.locator(`tr[data-task="${n}"]`).getByText('Done', { exact: true }).waitFor();
        }
        await step('Send to quality check');
        await page.locator('main').getByText('Quality check', { exact: true }).first().waitFor();
        // Segregation of duties (T-73): the owner, who did the work, may check it only with a reason.
        await page.getByText('You worked on this job. As the owner you may check it yourself').waitFor();
        const timeline = await page.locator('#timeline-title').locator('xpath=../..').innerText();
        assert(
          /Job card opened[\s\S]*Approved[\s\S]*In progress[\s\S]*Task done[\s\S]*Quality check/.test(
            timeline,
          ),
          timeline,
        );
        await shot('job-card-en');
      },
    );

    await check(
      'Job card printout: check-in sheet with inspection, photos and agreed work; prints without the app',
      async () => {
        await page.goto(jobUrl);
        await Promise.all([
          page.waitForURL(/\/print$/),
          page.getByRole('link', { name: 'Print check-in sheet' }).click(),
        ]);
        const sheet = page.locator('article[data-sheet=checkin]');
        await sheet.getByRole('heading', { name: 'Vehicle check-in sheet' }).waitFor();
        const text = await sheet.innerText();
        for (const s of [
          `JC-${YEAR}-000001`,
          '123 456',
          'Khalid Al-Marri',
          'Brakes squeal when cold',
          'Customer signature',
        ])
          assert(text.includes(s), `sheet lacks ${s}`);
        assert(
          /Needs attention\s*Scratch on rear bumper/.test(
            await sheet.locator('tr[data-print-item=body]').innerText(),
          ),
          'inspection',
        );
        assert(
          (await sheet.locator('tr[data-print-task="3"]').innerText()).includes('(from additional work 1)'),
          'addition task',
        );
        await page.waitForFunction(() => {
          const el = document.querySelector('article[data-sheet=checkin] img');
          return el instanceof HTMLImageElement && el.complete && el.naturalWidth > 0;
        });
        // The handover sheet waits for the quality check.
        assert(
          (await page.getByRole('link', { name: 'Vehicle handover sheet' }).count()) === 0,
          'handover offered',
        );
        await page.goto(`${page.url()}?doc=handover`);
        await page.getByText('The handover sheet is available once the job is ready or delivered.').waitFor();
        await page.goBack();
        await sheet.waitFor();
        await shot('job-checkin-sheet-en');
        await page.emulateMedia({ media: 'print' });
        assert(
          !(await page.getByRole('navigation', { name: 'Main navigation' }).first().isVisible()),
          'sidebar printed',
        );
        assert(!(await page.getByRole('button', { name: 'Print' }).isVisible()), 'print button printed');
        assert(await sheet.isVisible(), 'sheet not printed');
        if (shots)
          await page.pdf({
            path: join(shots, 'job-checkin-sheet-en.pdf'),
            format: 'A4',
            printBackground: true,
          });
        await page.emulateMedia({ media: 'screen' });
        await page.goto(page.url().replace('/en/', '/ar/'));
        assert((await page.getAttribute('html', 'dir')) === 'rtl', 'arabic sheet not rtl');
        await page.getByRole('heading', { name: 'نموذج استلام المركبة' }).waitFor();
        if (shots) {
          await page.emulateMedia({ media: 'print' });
          await page.pdf({
            path: join(shots, 'job-checkin-sheet-ar.pdf'),
            format: 'A4',
            printBackground: true,
          });
          await page.emulateMedia({ media: 'screen' });
        }
      },
    );

    await check('Labour time report: per technician, with entries and completed tasks', async () => {
      await page.goto(`${base()}/labour-time`);
      const row = page.locator('tr[data-technician="E2E Owner"]');
      await row.waitFor();
      const cells = await row.locator('td').allInnerTexts();
      // clocked, jobs, tasks done, done without time, estimated, actual, efficiency
      assert(cells[1] === '1' && cells[2] === '2' && cells[3] === '1', cells.join(' | '));
      assert(cells[4] === '1.50', `estimate of the timed task: ${cells.join(' | ')}`);
      await shot('labour-report-en');
    });

    await check('Workshop: the board shows the job under Quality check; plate search finds it', async () => {
      await page.goto(`${base()}/jobs`);
      const col = page
        .getByRole('listitem')
        .filter({ has: page.getByRole('heading', { name: 'Quality check' }) });
      await col.locator(`a[data-job="JC-${YEAR}-000001"]`).waitFor();
      await shot('job-board-en');
      await page.goto(`${base()}/search?q=123456`);
      await page
        .locator('#results-job-title')
        .locator('xpath=../..')
        .getByText(`JC-${YEAR}-000001`)
        .waitFor();
      await page.locator('#results-vehicle-title').locator('xpath=../..').getByText('123 456').waitFor();
    });

    await check(
      'Full inspection report: record with the body diagram, photo, complete, share a private link, switch it off',
      async () => {
        const sharp = createRequire(join(root, 'apps/api/package.json'))('sharp');
        const tiny = await sharp({ create: { width: 320, height: 240, channels: 3, background: '#2255aa' } })
          .png()
          .toBuffer();
        await page.goto(jobUrl);
        await Promise.all([
          page.waitForURL(/\/inspection$/),
          page.locator('#full-inspection').getByRole('link', { name: 'Start full inspection' }).click(),
        ]);
        await Promise.all([
          page.waitForURL(/\/inspection$/),
          page.getByRole('button', { name: 'Start full inspection' }).click(),
        ]);
        await page.locator('#vir-form').waitFor();
        // Rate a panel by hand: the body diagram follows at once.
        await page.locator('#pt-hood').getByText('Needs repair', { exact: true }).click();
        await page.locator('#pt-hood').getByText('Repainted', { exact: true }).click();
        await page.locator('input[name=reading_hood]').fill('320');
        await page.locator('svg [data-panel=hood][data-rating=bad]').first().waitFor();
        // Everything else very good; the engine health percentage and the odometer.
        await page.evaluate(() => {
          for (const el of document.querySelectorAll('#vir-form input[type=radio][value=very_good]')) {
            const name = el.getAttribute('name');
            if (!document.querySelector(`#vir-form input[name="${name}"]:checked`)) el.checked = true;
          }
        });
        await page.locator('input[name=reading_engine_health]').fill('88');
        await page.locator('input[name=odometer]').fill('120500');
        await page
          .locator('textarea[name=general_important]')
          .fill('Hood refinished after a minor front impact.');
        await Promise.all([
          page.waitForURL(/\/inspection\?saved=1$/),
          page.getByRole('button', { name: 'Save draft' }).click(),
        ]);
        // A photo for the hood.
        await page.locator('select[name=pointKey]').selectOption('hood');
        await page
          .locator('input[name=files]')
          .setInputFiles({ name: 'hood.png', mimeType: 'image/png', buffer: tiny });
        await Promise.all([
          page.waitForURL(/\/inspection#pt-hood$/),
          page.getByRole('button', { name: 'Add photos' }).click(),
        ]);
        await page.locator('#photos img').first().waitFor();
        await shot('inspection-record-en');
        page.once('dialog', (d) => d.accept());
        await Promise.all([
          page.waitForURL(/\/inspection$/),
          page.getByRole('button', { name: 'Save and complete' }).click(),
        ]);
        await page.locator('article[data-report=completed]').waitFor();
        await page.locator('#pt-hood img').waitFor();
        await page.getByText('Hood refinished after a minor front impact.').waitFor();
        await page.locator('svg [data-panel=hood][data-rating=bad]').first().waitFor();
        const grade = await page
          .locator('#vir-head')
          .locator('xpath=ancestor::section[1]')
          .getByRole('img')
          .first()
          .getAttribute('aria-label');
        assert(/Grade A\+/.test(grade ?? ''), `expected grade A+, got ${grade}`);
        await shot('inspection-report-en');

        // Share: the link is shown once and opens without signing in, with no customer details.
        await page.locator('input[name=expiresInDays]').fill('7');
        await page.getByRole('button', { name: 'Create link' }).click();
        const link = (await page.getByTestId('share-link').textContent())?.trim() ?? '';
        assert(/\/en\/r\/[A-Za-z0-9_-]{43}$/.test(link), `unexpected link ${link}`);
        const shared = link.replace(/^https?:\/\/[^/]+/, WEB);
        const anon = await browser.newContext({ locale: 'en-GB' });
        const visitor = await anon.newPage();
        await visitor.goto(shared);
        await visitor.locator('article[data-report=completed]').waitFor();
        await visitor.getByText('Land Cruiser').first().waitFor();
        assert(
          !(await visitor.content()).includes('Khalid'),
          'customer name must not appear on the shared page',
        );
        await visitor.locator('#pt-hood img').waitFor();
        await visitor.goto(shared.replace('/en/r/', '/ar/r/'));
        await visitor.getByRole('heading', { name: 'تقرير الفحص الشامل' }).waitFor();
        assert((await visitor.locator('html').getAttribute('dir')) === 'rtl', 'Arabic page is right-to-left');
        if (shots)
          await visitor.screenshot({ path: join(shots, 'inspection-shared-ar.png'), fullPage: true });

        // Switch it off: the visitor's page stops working.
        await page.reload();
        await page.locator('#share').getByRole('button', { name: 'Switch off' }).click();
        await Promise.all([
          page.waitForURL(/\/inspection#share$/),
          page.getByRole('dialog').getByRole('button', { name: 'Switch off' }).click(),
        ]);
        await page.locator('#share [data-share=off]').waitFor();
        await visitor.goto(shared);
        await visitor.getByRole('heading', { name: 'Report not available' }).waitFor();
        await anon.close();
      },
    );

    await check('Car wash sheet: filled from the vehicle, one A4 page, fits a phone', async () => {
      await page.goto(`${base()}/search?q=123456`);
      await page.locator('#results-vehicle-title').locator('xpath=../..').getByRole('link').first().click();
      await page.waitForURL(/\/vehicles\/[0-9a-f-]{36}$/);
      await page.locator('main').getByRole('link', { name: 'Car wash sheet' }).click();
      await page.waitForURL(/car-wash\/sheet\?vehicle=/);
      const sheet = page.locator('[data-sheet="wash"]');
      await sheet.locator('[data-wash-field="wash.plate"]').getByText('123 456').waitFor();
      for (const k of ['wash.name', 'wash.mobile', 'wash.model', 'wash.date', 'wash.time'])
        assert((await sheet.locator(`[data-wash-field="${k}"]`).innerText()).trim(), `${k} is empty`);
      assert((await sheet.locator('tbody tr').count()) === 10, 'the wash table has ten lines');
      await sheet.getByText('غسيل بدون تشحيم').waitFor();
      // Earlier checks leave the page in screen media, which page.pdf would then print.
      await page.emulateMedia({ media: 'print' });
      const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
      await page.emulateMedia({ media: 'screen' });
      const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
      assert(pages === 1, `the sheet prints on ${pages} pages`);
      await shot('wash-sheet');
      await page.setViewportSize({ width: 320, height: 700 });
      try {
        await page.goto(`${base()}/car-wash/sheet`);
        await sheet.waitFor();
        const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        assert(wide <= 0, `${wide}px of sideways scroll at 320 px`);
      } finally {
        await page.setViewportSize({ width: 1280, height: 900 });
      }
    });

    await check(
      'Car wash: a station and a service, an order taken in, washed, approved and released',
      async () => {
        await page.goto(`${base()}/car-wash/setup`);
        const station = page.getByRole('form', { name: 'Add station' });
        await station.getByLabel('Code').fill('W1');
        await station.getByLabel('Station name').fill('Wash 1');
        await station.getByRole('button', { name: 'Add station' }).click();
        await page.locator('[data-setup="W1"]').waitFor();
        await page.goto(`${base()}/car-wash/services`);
        const add = page.getByRole('form', { name: 'Add service' });
        await add.getByLabel('Code').fill('BODY');
        await add.getByLabel('Service name', { exact: true }).fill('Body wash');
        await add.getByLabel('Price: 4x4 small / medium').fill('30');
        await add.getByRole('button', { name: 'Add service' }).click();
        await page.locator('[data-service="BODY"]').getByText('30.00').waitFor();
        await page.goto(`${base()}/car-wash`);
        await page.getByRole('link', { name: 'New wash order' }).click();
        await takeIn(page, { crew: true, total: '30.00' });
        await page.waitForURL(/car-wash\/orders\/[0-9a-f-]{36}$/);
        const orderUrl = page.url();
        await page.getByRole('form', { name: 'Start washing' }).getByRole('button').click();
        await page.getByRole('form', { name: 'Finish washing' }).getByRole('button').click();
        await page.getByRole('form', { name: 'Approve' }).getByRole('button').click();
        const release = page.getByRole('form', { name: 'Release unpaid' });
        await release.getByLabel('Reason').fill('Staff car');
        await release.getByRole('button').click();
        await page.locator('[data-event="released"]').waitFor();
        await shot('wash-order');
        assert((await page.locator('[data-event]').count()) === 6, 'six steps in the history');
        await page.goto(`${base()}/car-wash`);
        await page.locator('[data-column="closed"] [data-order]').first().waitFor();
        await shot('wash-board');
        await page.setViewportSize({ width: 320, height: 700 });
        try {
          for (const path of [
            'car-wash',
            'car-wash/new',
            'car-wash/bookings',
            'car-wash/commissions',
            'car-wash/offers',
            'car-wash/reports',
            'car-wash/history',
            'car-wash/services',
            'car-wash/setup',
            orderUrl.replace(`${base()}/`, ''),
          ]) {
            await page.goto(`${base()}/${path}`);
            await page.waitForLoadState('networkidle');
            const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
            assert(wide <= 0, `${path}: ${wide}px of sideways scroll at 320 px`);
          }
          await page.goto(`${base().replace('/en/', '/ar/')}/car-wash`);
          await page.getByRole('heading', { name: 'لوحة غسيل السيارات' }).waitFor();
          await shot('wash-board-phone-ar');
        } finally {
          await page.setViewportSize({ width: 1280, height: 900 });
        }
      },
    );

    await check(
      'Car wash: taking a car in is four steps of choosing, forward and back, and fits a phone',
      async () => {
        await page.goto(`${base()}/car-wash/new`);
        const form = page.getByRole('form', { name: 'New wash order' });
        const next = form.getByRole('button', { name: 'Next' });
        assert(await next.isDisabled(), 'Next waits for a car');
        await form.locator('[data-car]').first().click();
        await next.click();
        assert(await next.isDisabled(), 'Next waits for a wash');
        await form.getByRole('button', { name: '4x4 small / medium' }).click();
        await form.getByRole('button', { name: /Body wash/ }).click();
        await shot('wash-wizard-services');
        await next.click();
        await form.locator('[data-washer]').first().click();
        assert(
          (await form.locator('[data-station="auto"]').getAttribute('aria-pressed')) === 'true',
          'a washer chosen means the first free station',
        );
        await next.click();
        await form.getByText('Check the order, then create it.').waitFor();
        await shot('wash-wizard-review');
        await form.getByRole('button', { name: 'Back' }).click();
        await form.getByRole('button', { name: 'Back' }).click();
        assert(
          (await form.getByRole('button', { name: /Body wash/ }).getAttribute('aria-pressed')) === 'true',
          'going back keeps the washes',
        );
        await page.setViewportSize({ width: 320, height: 700 });
        try {
          await page.goto(`${base()}/car-wash/new`);
          await form.locator('[data-car]').first().waitFor();
          const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          assert(wide <= 0, `${wide}px of sideways scroll at 320 px`);
        } finally {
          await page.setViewportSize({ width: 1280, height: 900 });
        }
      },
    );

    await check('Car wash menu: five entries, and the settings are tabs under Wash setup', async () => {
      await page.goto(`${base()}/car-wash`);
      const menu = page.getByRole('navigation', { name: 'Main navigation' });
      for (const name of ['Wash board', 'Wash bookings', 'Wash history', 'Wash reports', 'Wash setup'])
        await menu.getByRole('link', { name, exact: true }).waitFor();
      for (const name of ['Wash dashboard', 'Wash services', 'Wash offers', 'Wash commissions'])
        assert(
          (await menu.getByRole('link', { name, exact: true }).count()) === 0,
          `${name} is still in the menu`,
        );
      await menu.getByRole('link', { name: 'Wash setup', exact: true }).click();
      await page.getByRole('main').getByRole('link', { name: 'Offers', exact: true }).click();
      await page.waitForURL(/car-wash\/offers/);
      assert(
        (await menu.getByRole('link', { name: 'Wash setup', exact: true }).getAttribute('aria-current')) ===
          'page',
        'Wash setup stays marked on its tabs',
      );
    });

    await check(
      'Job cards: add a category, set it on a job, filter the board and the history by it',
      async () => {
        await page.goto(`${base()}/jobs/categories`);
        const add = page.getByRole('form', { name: 'Add category' });
        await add.getByLabel('Name', { exact: true }).fill('Brake work');
        await add.getByRole('button', { name: 'Add category' }).click();
        await page.locator('[data-job-category="Brake work"]').waitFor();
        await page.goto(`${base()}/jobs`);
        await Promise.all([
          page.waitForURL(/\/jobs\/[0-9a-f-]{36}$/),
          page.locator(`a[data-job="JC-${YEAR}-000001"]`).click(),
        ]);
        const set = page.getByRole('form', { name: 'Set category' });
        await set.getByLabel('Category').selectOption({ label: 'Brake work' });
        await set.getByRole('button', { name: 'Set category' }).click();
        await page.locator('[data-job-category-value]', { hasText: 'Brake work' }).waitFor();
        await page.goto(`${base()}/jobs`);
        await page.getByRole('link', { name: /^Brake work/ }).click();
        await page.waitForURL(/category=/);
        await page.locator(`[data-stage=qc] a[data-job="JC-${YEAR}-000001"]`).waitFor();
        await shot('job-board-category-en');
        // Nothing cancelled in that category: the empty screen says how to go back.
        await page.locator('[data-job-show=cancelled]').click();
        await page.getByText('No rows match this filter.').waitFor();
        await page.getByRole('link', { name: 'Clear filters' }).first().click();
        await page.waitForURL((u) => !u.searchParams.has('category'));
        await page.goto(`${base()}/jobs?q=zzzz`);
        await page.locator('[data-active-filter=q]').waitFor();
        await page.getByText('No rows match this filter.').waitFor();
      },
    );

    await check(
      'Appointments: set workshop hours, book a free slot, refuse a double booking, check in to a job card',
      async () => {
        await page.goto(`${base()}/appointments`);
        await page.getByText('The workshop hours of this branch are not set yet').waitFor();
        await Promise.all([
          page.waitForURL(/\/appointments\/settings\?branch=/),
          page.getByRole('link', { name: 'Set workshop hours' }).click(),
        ]);
        await page.locator('#h-bays').fill('2');
        for (const d of [0, 1, 2, 3, 4, 5, 6]) await page.locator(`input[name=open_${d}]`).check();
        await Promise.all([
          page.waitForURL(/\/appointments\?branch=/),
          page.getByRole('button', { name: 'Save hours' }).click(),
        ]);
        await page.getByRole('link', { name: 'Next day' }).click();
        const nine = page.locator('tr[data-slot="09:00"]');
        await nine.getByText('2 of 2 free').waitFor();
        await shot('appointments-empty-en');
        await Promise.all([
          page.waitForURL(/\/appointments\/new\?/),
          nine.getByRole('link', { name: '+ Book' }).click(),
        ]);
        await page.locator('#appt-service').fill('Oil change and filter');
        await Promise.all([
          page.waitForURL(/\/appointments\/[0-9a-f-]{36}$/),
          page.getByRole('button', { name: 'Book', exact: true }).click(),
        ]);
        const apptUrl = page.url();
        await page.locator('main').getByText('Booked', { exact: true }).waitFor();
        await page.getByRole('link', { name: 'Back' }).click();
        await page.locator('tr[data-slot="09:00"]').getByText('1 of 2 free').waitFor();
        await page.locator('tr[data-slot="09:00"]').getByText('Oil change and filter').waitFor();
        await shot('appointments-day-en');
        // The week counts the booking; the day narrows by plate or service and lists the same booking.
        const dayUrl = page.url();
        await page.locator('[data-week-day][aria-current=date]', { hasText: '1 booked' }).waitFor();
        await page
          .getByRole('searchbox', { name: 'Search plate, customer, phone or service' })
          .fill('oil change');
        await page.getByRole('button', { name: 'Show', exact: true }).click();
        await page.locator('[data-active-filter=q]').waitFor();
        await page.locator('tr[data-slot="09:30"]').waitFor({ state: 'detached' });
        await page.locator('tr[data-slot="09:00"] [data-appointment="123 456"]').waitFor();
        await page.getByRole('link', { name: 'List', exact: true }).click();
        await page.locator('tr[data-appointment-row="123 456"]').waitFor();
        await page.goto(`${dayUrl}&q=zzzz`);
        await page.getByText('No rows match this filter.').waitFor();
        await page.getByRole('link', { name: 'Clear filters' }).first().click();
        await page.locator('tr[data-slot="09:30"]').waitFor();
        // The same car cannot be booked twice at overlapping times; the server says why.
        await page.locator('tr[data-slot="09:30"]').getByRole('link', { name: '+ Book' }).click();
        await page.locator('#appt-service').fill('Second booking');
        await page.getByRole('button', { name: 'Book', exact: true }).click();
        await page
          .locator('form [role=alert]')
          .getByText('This vehicle already has an appointment at that time')
          .waitFor();
        // Check-in turns the appointment into a job card.
        await page.goto(apptUrl);
        await Promise.all([
          page.waitForURL(/\/jobs\/new\?.*appointment=/),
          page.getByRole('link', { name: 'Check in (open job card)' }).click(),
        ]);
        assert(
          (await page.locator('#job-complaint').inputValue()) === 'Oil change and filter',
          'complaint not prefilled',
        );
        await page.locator('#job-odometer').fill('120900');
        await page.locator('input[name=taskDescription]').first().fill('Oil and filter change');
        await page.locator('input[name=taskHours]').first().fill('0.75');
        await Promise.all([
          page.waitForURL(/\/jobs\/[0-9a-f-]{36}$/),
          page.getByRole('button', { name: 'Open job card' }).click(),
        ]);
        await page.getByRole('heading', { name: `JC-${YEAR}-000002` }).waitFor();
        await page.goto(apptUrl);
        await page.locator('main').getByText('Checked in', { exact: true }).waitFor();
        await page.getByRole('link', { name: `JC-${YEAR}-000002` }).waitFor();
      },
    );

    await check(
      'Settings: letterhead with logo, tax set up by the accountant (no built-in rate), labour rate and discount limit; the job sheet shows the letterhead',
      async () => {
        await page.goto(`${base()}/settings/company`);
        const profile = page.getByRole('form', { name: 'Company profile' });
        await profile.getByLabel('Commercial registration (CR) no.').fill('1234567');
        await profile.getByLabel('Phone').fill('+974 4444 1234');
        await profile.getByLabel('Address (English)').fill('Industrial Area, Street 24, Doha');
        await profile.getByRole('button', { name: 'Save' }).click();
        await page.waitForLoadState('networkidle');
        assert(
          (await page.getByLabel('Commercial registration (CR) no.').inputValue()) === '1234567',
          'CR saved',
        );
        const sharp = createRequire(join(root, 'apps/api/package.json'))('sharp');
        const logo = await sharp({ create: { width: 800, height: 200, channels: 3, background: '#1d4ed8' } })
          .png()
          .toBuffer();
        const up = page.getByRole('form', { name: 'Upload logo' });
        await up
          .locator('input[name=file]')
          .setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: logo });
        await up.getByRole('button', { name: 'Upload logo' }).click();
        await page.waitForFunction(() => {
          const el = document.querySelector('img[alt="Logo"]');
          return el instanceof HTMLImageElement && el.complete && el.naturalWidth === 600;
        });

        await page.goto(`${base()}/settings/tax`);
        await page.getByText('No tax is applied to sales.').waitFor();
        const add = page.getByRole('form', { name: 'Add tax code' });
        await add.getByLabel('Code').fill('vat-std');
        await add.getByLabel('Name', { exact: true }).fill('VAT standard');
        await add.getByRole('button', { name: 'Add tax code' }).click();
        const code = page.locator('[data-tax-code="VAT-STD"]');
        await code.getByText('not set yet').waitFor();
        const rate = page.getByRole('form', { name: 'Add rate VAT-STD' });
        await rate.getByLabel('Percent').fill('0');
        await rate.getByRole('button', { name: 'Add rate' }).click();
        await code.getByText('0 %').waitFor();
        const ts = page.getByRole('form', { name: 'Tax settings' });
        await ts.getByLabel('Default tax on sales').selectOption({ label: 'VAT-STD — VAT standard' });
        await ts.getByRole('button', { name: 'Save' }).click();
        await page.getByText('Default tax on sales: VAT-STD').waitFor();
        await shot('settings-tax-en');

        await page.goto(`${base()}/settings/pricing`);
        const doh = page.getByRole('form', { name: 'Add rate DOH' });
        await doh.getByLabel('Per hour (QAR)').fill('150');
        await doh.getByRole('button', { name: 'Add rate' }).click();
        await page.locator('[data-branch-rate=DOH]').getByText('150.00 QAR / h').waitFor();
        const lim = page.getByRole('form', { name: 'Managers’ discount limit' });
        await lim.getByLabel('Percent').fill('10');
        await lim.getByRole('button', { name: 'Save' }).click();
        await page.locator('[data-discount-limit]').getByText('10 %').waitFor();

        await page.goto(`${jobUrl}/print`);
        const head = page.locator('[data-letterhead]');
        await head.getByText('1234567').waitFor();
        await head.getByText('Industrial Area, Street 24, Doha').waitFor();
        await page.waitForFunction(() => {
          const el = document.querySelector('[data-letterhead] img');
          return el instanceof HTMLImageElement && el.complete && el.naturalWidth > 0;
        });
        await shot('job-sheet-letterhead-en');
      },
    );

    await check(
      'Quote: priced from the labour rate, owner-only discount above the limit, price change, issue, print, customer approval',
      async () => {
        await page.goto(jobUrl);
        const card = page.locator('section[aria-labelledby=quote-title]');
        await card.getByRole('button', { name: 'Create quote' }).click();
        await card.locator('[data-quote=draft]').waitFor();
        await card.locator('[data-quote-total]').getByText('450.00 QAR').waitFor(); // 3 h × 150
        const edit = page.getByRole('form', { name: 'Edit quote' });
        await edit.getByLabel('Discount (%)').fill('15');
        await edit.getByLabel('Reason for the discount').fill('Fleet customer');
        await edit.getByRole('button', { name: 'Save changes' }).click();
        await card.getByText(/above the managers’ limit of 10 %/).waitFor();
        // The owner set it, so the owner cannot approve it either.
        assert(
          (await card.getByRole('button', { name: 'Approve discount' }).count()) === 0,
          'self-approval offered',
        );
        await card.getByRole('button', { name: 'Issue quote' }).click();
        await card.getByText(/the owner must approve it first/).waitFor();
        const edit2 = page.getByRole('form', { name: 'Edit quote' });
        await edit2.getByLabel('Discount (%)').fill('5');
        await edit2.getByLabel('Set price 2').fill('50');
        await edit2.getByLabel('Why this price 2').fill('Short test drive');
        await edit2.getByRole('button', { name: 'Save changes' }).click();
        await card.locator('[data-quote-total]').getByText('403.75 QAR').waitFor(); // (450 − 75 + 50) − 5 %
        await card.getByRole('button', { name: 'Issue quote' }).click();
        await card.getByText('Waiting for the customer', { exact: true }).waitFor();
        await card.getByText(`Q-${YEAR}-000001`).waitFor();
        await shot('quote-issued-en');
        await Promise.all([
          page.waitForURL(/\/quotes\/[0-9a-f-]{36}\/print$/),
          card.getByRole('link', { name: 'Print quote' }).click(),
        ]);
        const sheet = page.locator('article[data-sheet=quote]');
        await sheet.getByText(`Q-${YEAR}-000001`, { exact: true }).waitFor();
        await sheet.locator('[data-letterhead]').getByText('1234567').waitFor();
        assert((await sheet.locator('[data-print-totals]').innerText()).includes('403.75'), 'printed total');
        if (shots) {
          await page.emulateMedia({ media: 'print' });
          await page.pdf({ path: join(shots, 'quote-en.pdf'), format: 'A4', printBackground: true });
          await page.emulateMedia({ media: 'screen' });
        }
        await page.goto(jobUrl);
        const decide = page.getByRole('form', { name: 'Record the customer’s decision' });
        await decide.getByRole('button', { name: 'Save decision' }).click();
        await card.getByText('Approved by the customer', { exact: true }).first().waitFor();
        await page
          .locator('#timeline-title')
          .locator('xpath=../..')
          .getByText('Quote approved by the customer')
          .waitFor();
      },
    );

    await check(
      'Bays: set up bays, put a car on a bay, refuse to deactivate it, move the car from the job card',
      async () => {
        await page.goto(`${base()}/bays`);
        await page.getByText('No bays yet.').waitFor();
        const add = page.getByRole('form', { name: 'Add bay' });
        for (const [code, name] of [
          ['b1', 'Bay 1'],
          ['L1', 'Lift 1'],
        ]) {
          await add.getByLabel('Code').fill(code);
          await add.getByLabel('Name').fill(name);
          await add.getByRole('button', { name: 'Add bay' }).click();
          await page.locator(`li[data-bay="${code.toUpperCase()}"]`).waitFor();
        }
        const waiting = page.locator(`li[data-waiting="JC-${YEAR}-000002"]`);
        await page.locator(`li[data-waiting="JC-${YEAR}-000001"]`).waitFor();
        await waiting.getByRole('combobox').selectOption({ label: 'B1 · Bay 1' });
        await waiting.getByRole('button', { name: 'Put on bay' }).click();
        const b1 = page.locator('li[data-bay="B1"]');
        await b1.getByText(`JC-${YEAR}-000002`).waitFor();
        await b1.getByText('Occupied', { exact: true }).waitFor();
        await shot('bays-en');
        const edit = page.getByRole('form', { name: 'Edit bay B1' });
        await edit.getByLabel('Status').selectOption('false');
        await edit.getByRole('button', { name: 'Save' }).click();
        await edit.getByText(new RegExp(`has JC-${YEAR}-000002 on it; move the car first`)).waitFor();
        await Promise.all([
          page.waitForURL(/\/jobs\/[0-9a-f-]{36}$/),
          b1.getByRole('link', { name: `JC-${YEAR}-000002` }).click(),
        ]);
        await page.getByText('B1 — Bay 1').first().waitFor();
        const panel = page.getByRole('form', { name: 'Bay' });
        await panel.getByRole('combobox').selectOption({ label: 'L1 · Lift 1' });
        await panel.getByRole('button', { name: 'Move' }).click();
        await page.getByText('L1 — Lift 1').first().waitFor();
        await page
          .locator('#timeline-title')
          .locator('xpath=../..')
          .getByText('Bay changed')
          .nth(1)
          .waitFor();
      },
    );

    await check('Phones get a bottom bar, a module picker, card tables and no sideways scroll', async () => {
      await page.setViewportSize({ width: 320, height: 700 });
      try {
        for (const path of ['', 'journals', 'parts', 'jobs', 'roles', 'settings/company']) {
          await page.goto(`${WEB}/en/c/${companyId}/${path}`);
          await page.waitForLoadState('networkidle');
          const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          assert(wide <= 0, `${path || 'dashboard'}: ${wide}px of sideways scroll at 320 px`);
        }
        await page.goto(`${WEB}/en/c/${companyId}/journals`);
        const table = page.locator('main table[data-stacked]').first();
        await table.waitFor();
        assert(
          (await table.evaluate((t) => t.scrollWidth - t.parentElement.clientWidth)) <= 0,
          'cards are wider than the screen',
        );
        await page.locator('main select[data-sort]').first().waitFor();
        const bar = page.getByRole('navigation', { name: 'Quick navigation' });
        await bar.getByRole('button', { name: 'Modules' }).click();
        const sheet = page.getByRole('dialog', { name: 'Modules' });
        await sheet.getByRole('searchbox', { name: 'Find a page' }).fill('vehic');
        await sheet.getByRole('link', { name: 'Vehicles' }).click();
        await page.waitForURL(/\/vehicles$/);
        await sheet.waitFor({ state: 'hidden' });
        await bar.getByRole('button', { name: 'Modules' }).click();
        await sheet.locator('[data-modules="recent"]').getByRole('link', { name: 'Vehicles' }).waitFor();
        await page.keyboard.press('Escape');
        await bar.getByRole('button', { name: 'New' }).click();
        await page.getByRole('dialog').getByRole('link', { name: 'New job card' }).click();
        await page.waitForURL(/\/jobs\/new$/);
        await page.getByRole('link', { name: /^Back to / }).click();
        await page.waitForURL(/\/jobs$/);
        // Secondary filters wait behind their button.
        const technician = page.locator('main select[name="technician"]');
        assert(!(await technician.isVisible()), 'secondary filters should start folded');
        await page.getByRole('button', { name: 'More filters' }).click();
        await technician.waitFor();
        await bar.getByRole('button', { name: 'Account' }).click();
        await page.getByRole('dialog').getByRole('button', { name: 'Sign out' }).waitFor();
        await page.keyboard.press('Escape');
        await shot('phone-jobs');
      } finally {
        await page.setViewportSize({ width: 1280, height: 900 });
      }
    });

    await check(
      'Arabic pages are right-to-left with translated navigation, and fit a phone screen',
      async () => {
        await page.setViewportSize({ width: 390, height: 844 });
        for (const path of [
          'journals',
          `journals/${journalId}`,
          'journals/new',
          'accounts',
          'periods',
          'audit',
          `trial-balance?${nov}`,
          'ledger',
          'search?q=cash',
          'exports',
          'notifications',
          'jobs',
          'vehicles',
          'customers',
          'jobs/new',
          'appointments',
          'labour-time',
          'bays',
          'settings/company',
          'settings/tax',
          'settings/pricing',
          'parts',
          'stock',
          'suppliers',
          'supplier-bills',
          'special-orders',
          'transfers',
          'reports',
          'reports/balance-sheet',
          'reports/low-stock',
          'reports/targets',
          'alerts',
          jobUrl.slice(jobUrl.indexOf('/jobs/') + 1),
          `${jobUrl.slice(jobUrl.indexOf('/jobs/') + 1)}/print`,
        ]) {
          await page.goto(`${WEB}/ar/c/${companyId}/${path}`);
          assert((await page.getAttribute('html', 'dir')) === 'rtl', `${path}: not rtl`);
          // On phones the sidebar becomes a drawer behind the menu button.
          await page.getByRole('button', { name: 'فتح القائمة' }).waitFor();
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth,
          );
          assert(overflow <= 0, `${path}: horizontal scroll of ${overflow}px`);
          if (path === 'journals/new') await shot('journal-new-ar-phone');
          if (path === `journals/${journalId}`) await shot('journal-detail-ar-phone');
          if (path.startsWith('trial-balance')) await shot('trial-balance-ar-phone');
        }
        await page.getByRole('button', { name: 'فتح القائمة' }).click();
        const drawer = page.getByRole('dialog');
        await drawer.getByRole('navigation', { name: 'التنقل الرئيسي' }).waitFor();
        await drawer.getByRole('link', { name: 'القيود' }).waitFor();
        await page.keyboard.press('Escape');
        await page.setViewportSize({ width: 1280, height: 900 });
      },
    );

    const staffUser = `staff-${randomBytes(3).toString('hex')}`;
    let staffPassword = '';
    let staffProfile = '';
    await check('Create a custom role with grouped permissions; it appears in the matrix', async () => {
      await page.goto(`${base()}/roles`);
      const form = page.locator('#new-role-title').locator('xpath=../..');
      await form.getByLabel('Code').fill('JOURNAL_VIEWER');
      await form.getByLabel('Name', { exact: true }).fill('Journal viewer');
      for (const p of ['accounting.journal.read', 'accounting.account.read'])
        await form.locator(`input[name=permissions][value="${p}"]`).check();
      await Promise.all([
        page.waitForURL(/\/roles\/[0-9a-f-]{36}$/),
        form.getByRole('button', { name: 'New role' }).click(),
      ]);
      await page.getByRole('heading', { name: 'Journal viewer' }).waitFor();
      await page.goto(`${base()}/permissions`);
      await page.getByRole('columnheader', { name: 'Journal viewer' }).waitFor();
      const row = page.getByRole('row', { name: /View journals/ });
      assert((await row.getByLabel('Granted').count()) >= 2, 'matrix does not show the grant');
      await shot('permission-matrix-en');
    });

    await check('System roles are read-only', async () => {
      await page.goto(`${base()}/roles`);
      await page.getByRole('link', { name: 'Company administrator' }).click();
      await page.getByText('System roles cannot be changed or deleted.').waitFor();
      assert(await page.locator('#role-name').isDisabled(), 'system role name is editable');
      assert((await page.getByRole('button', { name: 'Save changes' }).count()) === 0, 'save offered');
    });

    await check(
      'Roles by module: add a ready-made car wash role; pickers group roles by module',
      async () => {
        await page.goto(`${base()}/roles`);
        const carwash = page.getByRole('region', { name: 'Car wash', exact: true });
        const crew = carwash.locator('[data-template="carwash-crew"]');
        await crew.getByText('Sees the wash board and washes the cars given to them.').waitFor();
        // The custom accounting role made above sits under its module, the administrator under the company.
        await page
          .getByRole('region', { name: 'Finance and accounting' })
          .getByRole('link', { name: 'Journal viewer' })
          .waitFor();
        await page
          .getByRole('region', { name: 'Whole company' })
          .getByRole('link', { name: 'Company administrator' })
          .waitFor();
        await crew.getByRole('button', { name: 'Add role: Car wash crew' }).click();
        await carwash.getByRole('link', { name: 'Car wash crew' }).waitFor();
        assert((await carwash.locator('[data-template="carwash-crew"]').count()) === 0, 'still offered');
        await page.goto(`${base()}/users`);
        const group = page.locator('#staff-roleId optgroup[label="Car wash"]');
        assert((await group.locator('option', { hasText: 'Car wash crew' }).count()) === 1, 'not grouped');
        await page.goto(`${base().replace('/en/', '/ar/')}/roles`);
        await page
          .getByRole('region', { name: 'مغسلة السيارات' })
          .getByRole('link', { name: 'عامل غسيل' })
          .waitFor();
        await shot('roles-by-module-ar');
      },
    );

    await check('Add a staff member: the temporary password is shown once', async () => {
      await page.goto(`${base()}/users`);
      await page.getByLabel('First name').fill('Sara');
      await page.getByLabel('Last name').fill('Cashier');
      await page.getByLabel('Username').fill(staffUser);
      await page.getByLabel('Email').fill(`${staffUser}@shop.invalid`);
      await page.getByLabel('Role', { exact: true }).selectOption({ label: 'Journal viewer' });
      await page.getByRole('button', { name: 'Add staff member' }).click();
      const secret = page.getByTestId('temporary-password');
      await secret.waitFor();
      staffPassword = (await secret.innerText()).trim();
      assert(/^[A-Za-z0-9_-]{16}$/.test(staffPassword), 'unexpected temporary password format');
      await page
        .getByRole('cell', { name: /Journal viewer/ })
        .first()
        .waitFor();
      await shot('users-en');
      staffProfile = await page.getByRole('link', { name: 'Open profile' }).getAttribute('href');
      // Reloading does not show the password again.
      await page.reload();
      assert((await page.getByTestId('temporary-password').count()) === 0, 'password shown again');
    });

    await check('Duplicate username is refused with a clear message', async () => {
      await page.getByLabel('First name').fill('Other');
      await page.getByLabel('Last name').fill('Person');
      await page.getByLabel('Username').fill(staffUser);
      await page.getByLabel('Email').fill(`other-${staffUser}@shop.invalid`);
      await page.getByLabel('Role', { exact: true }).selectOption({ label: 'Journal viewer' });
      await page.getByRole('button', { name: 'Add staff member' }).click();
      const alert = page.locator('form [role=alert]');
      await alert.waitFor();
      assert((await alert.innerText()).includes('already exists'), await alert.innerText());
    });

    const staffContext = await browser.newContext({
      locale: 'en-GB',
      viewport: { width: 1280, height: 900 },
    });
    const staffPage = await staffContext.newPage();
    staffPage.on('pageerror', (e) => pageErrors.push(`${staffPage.url()} → ${e.message}`));
    await check('The new staff member signs in and sees only what the role allows', async () => {
      await staffPage.goto(`${base()}/journals`);
      ({ newPassword: staffPassword } = await signIn(staffPage, {
        username: staffUser,
        password: staffPassword,
        done: (u) => u.startsWith(`${WEB}/en/c/${companyId}/journals`),
      }));
      if (shots) await staffPage.screenshot({ path: join(shots, 'staff-journals-en.png'), fullPage: true });
      const nav = staffPage.getByRole('navigation', { name: 'Main navigation' });
      await nav.getByRole('link', { name: 'Journals' }).waitFor();
      assert((await nav.getByRole('link', { name: 'Users' }).count()) === 0, 'Users link shown');
      assert((await nav.getByRole('link', { name: 'Branches' }).count()) === 0, 'Branches link shown');
      await nav.getByRole('link', { name: 'General ledger' }).waitFor();
      // Search respects the role: branches and people are not searchable for this staff member.
      await staffPage.goto(`${base()}/search?q=Doha`);
      await staffPage.getByText('Nothing matches “Doha”.').waitFor();
      // Export centre offers only the kinds this role may export, and nobody else's files.
      await staffPage.goto(`${base()}/exports`);
      const kinds = await staffPage.locator('#e-kind option').allInnerTexts();
      assert(kinds.join('|') === 'General ledger|Journal lines', `kinds: ${kinds}`);
      await staffPage.getByText('You have not requested any exports yet.').waitFor();
      assert(
        (await nav.getByRole('link', { name: 'Trial balance' }).count()) === 0,
        'Trial balance link shown',
      );
      await staffPage.goto(`${base()}/users`);
      await staffPage.getByText('You do not have permission for this.').waitFor();
    });

    await check('Profile: give and remove a role; own account cannot be changed', async () => {
      await page.goto(`${WEB}${staffProfile}`);
      await page.getByRole('heading', { name: 'Sara Cashier' }).waitFor();
      const access = page.locator('#access-title').locator('xpath=../..');
      await access.getByLabel('Role', { exact: true }).selectOption({ label: 'Company administrator' });
      await access.getByRole('button', { name: 'Give a role' }).click();
      await access.getByText('Company administrator').first().waitFor();
      const item = access.locator('li', { hasText: 'Company administrator' });
      await item.getByRole('button', { name: 'Remove' }).click();
      // Nothing happens until the question is answered, and Cancel keeps the role.
      const ask = page.getByRole('dialog', { name: 'Remove this role?' });
      await ask.getByRole('button', { name: 'Cancel' }).click();
      await ask.waitFor({ state: 'detached' });
      await item.waitFor();
      await item.getByRole('button', { name: 'Remove' }).click();
      await ask.getByRole('button', { name: 'Remove' }).click();
      await item.waitFor({ state: 'detached' });
      await shot('user-profile-en');
      // The staff member is told, in their inbox, that a role was given and removed.
      for (let i = 0; i < 20; i++) {
        await staffPage.goto(`${base()}/notifications`);
        if ((await staffPage.locator('li[data-notification]').count()) >= 2) break;
        await staffPage.waitForTimeout(500);
      }
      const staffInbox = await staffPage.locator('li[data-notification]').allInnerTexts();
      assert(
        staffInbox.some((x) =>
          x.includes('E2E Owner gave you the role “Company administrator” (All branches).'),
        ),
        staffInbox.join(' | '),
      );
      assert(
        staffInbox.some((x) => x.includes('E2E Owner removed your role “Company administrator”.')),
        staffInbox.join(' | '),
      );
      await page.goto(`${base()}/users`);
      await page.getByRole('link', { name: 'E2E Owner' }).click();
      await page.getByText('To change your own password or authenticator').waitFor();
    });

    await check(
      'Billing: a second person passes QC, the accountant’s posting accounts, invoice from the approved quote, no handover while owed, card and cash payments, printed invoice, delivery',
      async () => {
        // Sara (not on the job) is made an inspector for a moment and passes the quality check.
        await page.goto(`${WEB}${staffProfile}`);
        const access = page.locator('#access-title').locator('xpath=../..');
        await access.getByLabel('Role', { exact: true }).selectOption({ label: 'Company administrator' });
        await access.getByRole('button', { name: 'Give a role' }).click();
        await access.getByText('Company administrator').first().waitFor();
        await staffPage.goto(jobUrl);
        const qc = staffPage.getByRole('heading', { name: 'Quality check', level: 2 }).locator('xpath=..');
        await qc.getByRole('button', { name: 'Quality check' }).click();
        await staffPage.locator('main').getByText('Ready', { exact: true }).first().waitFor();
        const item = access.locator('li', { hasText: 'Company administrator' });
        await page.goto(`${WEB}${staffProfile}`);
        await page
          .locator('#access-title')
          .locator('xpath=../..')
          .locator('li', { hasText: 'Company administrator' })
          .getByRole('button', { name: 'Remove' })
          .click();
        await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click();
        await item.waitFor({ state: 'detached' });

        // The accountant's chart additions and posting accounts.
        await page.goto(`${base()}/accounts`);
        for (const [code, name, type] of [
          ['1150', 'Card clearing', 'asset'],
          ['1200', 'Customer receivable', 'asset'],
          ['1300', 'Bank', 'asset'],
          ['4000', 'Labour revenue', 'revenue'],
        ]) {
          await addAccount(code, name, type, 'posting');
          await page.getByRole('cell', { name, exact: true }).waitFor();
        }
        await page.goto(`${base()}/settings/posting`);
        const ps = page.getByRole('form', { name: 'Posting accounts' });
        await ps
          .locator('select[name=labourRevenueAccountId]')
          .selectOption({ label: '4000 — Labour revenue' });
        await ps
          .locator('select[name=receivableAccountId]')
          .selectOption({ label: '1200 — Customer receivable' });
        await ps.locator('select[name=cashAccountId]').selectOption({ label: '1100 — Cash' });
        await ps.locator('select[name=cardAccountId]').selectOption({ label: '1150 — Card clearing' });
        await ps.locator('select[name=bankAccountId]').selectOption({ label: '1300 — Bank' });
        await ps.getByRole('button', { name: 'Save' }).click();
        await page.waitForLoadState('networkidle');
        assert((await page.locator('select[name=receivableAccountId]').inputValue()) !== '', 'posting saved');

        // Invoice the approved quote; the car may not leave while money is owed.
        await page.goto(jobUrl);
        const bill = page.locator('section[aria-labelledby=billing-title]');
        await bill.getByRole('button', { name: `Invoice quote Q-${YEAR}-000001 (403.75 QAR)` }).click();
        const inv = bill.locator(`section[data-invoice="INV-${YEAR}-000001"]`);
        await inv.locator('[data-balance]').getByText('403.75 QAR').waitFor();
        const del = page.getByRole('heading', { name: 'Deliver to customer', level: 2 }).locator('xpath=..');
        await del.getByRole('button', { name: 'Deliver to customer' }).click();
        await del.getByText(new RegExp(`INV-${YEAR}-000001 still has 403.75 QAR to pay`)).waitFor();
        const pay = () => page.getByRole('form', { name: `Record payment INV-${YEAR}-000001` });
        await pay().getByLabel('Method').selectOption('card');
        await pay()
          .getByLabel(/^Amount/)
          .fill('100');
        await pay().getByRole('button', { name: 'Record payment' }).click();
        await pay().getByText('give the card slip or transfer reference').waitFor();
        await pay().getByLabel('Method').selectOption('card');
        await pay()
          .getByLabel(/^Amount/)
          .fill('100');
        await pay().getByLabel('Card slip / transfer ref.').fill('SLIP-4411');
        await pay().getByRole('button', { name: 'Record payment' }).click();
        await inv.locator('[data-balance]').getByText('303.75 QAR').waitFor();
        await pay().getByRole('button', { name: 'Record payment' }).click(); // cash, the balance
        await bill.locator('[data-clearance]').getByText('Paid — the car may leave').waitFor();
        await shot('billing-paid-en');
        await Promise.all([
          page.waitForURL(/\/invoices\/[0-9a-f-]{36}\/print$/),
          inv.getByRole('link', { name: 'Print invoice' }).click(),
        ]);
        const sheet = page.locator('article[data-sheet=invoice]');
        await sheet.getByText(`INV-${YEAR}-000001`, { exact: true }).waitFor();
        assert((await sheet.locator('[data-print-balance]').innerText()).includes('0.00'), 'printed balance');
        if (shots) {
          await page.emulateMedia({ media: 'print' });
          await page.pdf({ path: join(shots, 'invoice-en.pdf'), format: 'A4', printBackground: true });
          await page.emulateMedia({ media: 'screen' });
        }
        await page.goto(jobUrl);
        const del2 = page.getByRole('heading', { name: 'Deliver to customer', level: 2 }).locator('xpath=..');
        await del2.getByRole('button', { name: 'Deliver to customer' }).click();
        await page.locator('main').getByText('Delivered', { exact: true }).first().waitFor();
        await page.goto(`${jobUrl}/print?doc=handover`);
        await page
          .locator('article[data-sheet=handover]')
          .getByText(/Passed · Sara Cashier/)
          .waitFor();
      },
    );

    await check(
      'Car wash billing: wash account, discount, invoice, payment, hand-over, printed invoice',
      async () => {
        await page.goto(`${base()}/accounts`);
        await addAccount('4200', 'Car wash revenue', 'revenue', 'posting');
        await page.getByRole('cell', { name: 'Car wash revenue', exact: true }).waitFor();
        await page.goto(`${base()}/settings/posting`);
        const ps = page.getByRole('form', { name: 'Posting accounts' });
        await ps
          .locator('select[name=washRevenueAccountId]')
          .selectOption({ label: '4200 — Car wash revenue' });
        await ps.getByRole('button', { name: 'Save' }).click();
        await page.waitForLoadState('networkidle');
        // The body wash is written on the paper's "body" line.
        await page.goto(`${base()}/car-wash/services`);
        await page.locator('[data-service="BODY"] summary', { hasText: 'Save service' }).click();
        const edit = page.getByRole('form', { name: 'Save service BODY' });
        await edit.locator('select[name=sheetRow]').selectOption('body');
        await edit.getByRole('button', { name: 'Save service' }).click();
        await page.waitForLoadState('networkidle');
        await page.goto(`${base()}/car-wash/new`);
        await takeIn(page, { crew: true });
        await page.waitForURL(/car-wash\/orders\/[0-9a-f-]{36}$/);
        const orderUrl = page.url();
        for (const step of ['Start washing', 'Finish washing', 'Approve'])
          await page.getByRole('form', { name: step, exact: true }).getByRole('button').click();
        const bill = page.locator('section[aria-labelledby=billing-title]');
        await bill.getByText('Discount', { exact: true }).first().click();
        const discount = bill.getByRole('form', { name: 'Save discount' });
        await discount.getByLabel('Discount %').fill('5');
        await discount.getByLabel('Reason').fill('Regular customer');
        await discount.getByRole('button', { name: 'Save discount' }).click();
        await bill.locator('[data-wash-discount]').getByText('Regular customer').waitFor();
        await bill.getByRole('button', { name: /^Invoice [\d.,]+ QAR$/ }).click();
        const inv = bill.locator(`section[data-invoice="CWI-${YEAR}-000001"]`);
        await inv.getByText('Unpaid', { exact: true }).waitFor();
        assert(
          (await page.getByRole('form', { name: 'Hand over' }).count()) === 0,
          'no hand-over while owed',
        );
        await page
          .getByRole('form', { name: `Record payment CWI-${YEAR}-000001` })
          .getByRole('button')
          .click();
        await bill.locator('[data-wash-payment]').getByText('Paid — the car may leave').waitFor();
        await page.getByRole('form', { name: 'Hand over' }).getByRole('button').click();
        await page.locator('[data-event="collected"]').waitFor();
        await shot('wash-paid');
        await bill.getByRole('link', { name: 'Print invoice' }).click();
        await page.waitForURL(/\/invoice$/);
        const sheet = page.locator('[data-sheet="wash"]');
        await sheet.locator('[data-wash-number]').getByText(`CWI-${YEAR}-000001`).waitFor();
        await sheet.locator('[data-wash-row="smallSuv"]').first().getByText('30.00').waitFor();
        assert(
          (await sheet.locator('[data-wash-sum="bill.balance"]').innerText()).includes('0.00'),
          'balance',
        );
        await page.emulateMedia({ media: 'print' });
        const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
        await page.emulateMedia({ media: 'screen' });
        const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
        assert(pages === 1, `the invoice prints on ${pages} pages`);
        await shot('wash-invoice');
        await page.setViewportSize({ width: 320, height: 700 });
        try {
          await page.goto(orderUrl);
          await page.waitForLoadState('networkidle');
          const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          assert(wide <= 0, `${wide}px of sideways scroll on a paid order at 320 px`);
        } finally {
          await page.setViewportSize({ width: 1280, height: 900 });
        }
      },
    );

    await check(
      'Parts and stock: stock accounts, a part, receipts at weighted average, a counted adjustment, no negative stock, value matches the ledger',
      async () => {
        await page.goto(`${base()}/accounts`);
        for (const [code, name, type] of [
          ['1400', 'Inventory', 'asset'],
          ['2200', 'Goods received not invoiced', 'liability'],
          ['5900', 'Stock adjustments', 'expense'],
        ]) {
          await addAccount(code, name, type, 'posting');
          await page.getByRole('cell', { name, exact: true }).waitFor();
        }
        await page.goto(`${base()}/settings/posting`);
        const ps = page.getByRole('form', { name: 'Posting accounts' });
        await ps.locator('select[name=inventoryAccountId]').selectOption({ label: '1400 — Inventory' });
        await ps
          .locator('select[name=goodsReceivedAccountId]')
          .selectOption({ label: '2200 — Goods received not invoiced' });
        await ps
          .locator('select[name=stockAdjustmentAccountId]')
          .selectOption({ label: '5900 — Stock adjustments' });
        await ps.getByRole('button', { name: 'Save' }).click();
        await page.waitForLoadState('networkidle');
        assert(
          (await page.locator('select[name=inventoryAccountId]').inputValue()) !== '',
          'stock accounts saved',
        );

        await page.goto(`${base()}/parts/categories`);
        const newCategory = page.getByRole('form', { name: 'Add category' });
        await newCategory.getByLabel('Name', { exact: true }).fill('Lubricants');
        await newCategory.getByRole('button', { name: 'Add category' }).click();
        await page.locator('[data-category=Lubricants]').waitFor();
        await page.goto(`${base()}/parts`);
        await page.getByText('No parts yet.').waitFor();
        const add = page.getByRole('form', { name: 'Add part' });
        await add.getByLabel('SKU').fill('oil-5w30');
        await add.getByLabel('Name', { exact: true }).fill('Engine oil 5W-30');
        await add.getByLabel('Unit').selectOption('litre');
        await add.getByLabel('Category').selectOption({ label: 'Lubricants' });
        await Promise.all([
          page.waitForURL(/\/parts\/[0-9a-f-]{36}$/),
          add.getByRole('button', { name: 'Add part' }).click(),
        ]);
        await page.locator('[data-part-category]', { hasText: 'Lubricants' }).waitFor();
        const partUrl = page.url();
        // The category links to its parts; "No category" leaves this one out.
        await page.goto(`${base()}/parts/categories`);
        await page.getByRole('link', { name: 'View parts (1)' }).click();
        await page.locator('tr[data-part="OIL-5W30"]').waitFor();
        // Filters show as removable chips; stock choices carry counts and the empty result says how to go back.
        await page.locator('[data-active-filter=category]').waitFor();
        await page.locator('[data-stock-filter=none]', { hasText: '1' }).click();
        await page.waitForURL(/stock=none/);
        await page.locator('[data-active-filter=category]').click();
        await page.waitForURL((u) => !u.searchParams.has('category'));
        await page.locator('[data-stock-filter=in]', { hasText: '0' }).click();
        await page.getByText('No rows match this filter.').waitFor();
        await page.getByRole('link', { name: 'Clear filters' }).first().click();
        await page.locator('tr[data-part="OIL-5W30"]').waitFor();
        await page.getByRole('searchbox', { name: 'Search SKU, name or brand' }).fill('zzzz');
        await page.getByRole('button', { name: 'Search', exact: true }).last().click();
        await page.getByText('No rows match this filter.').waitFor();
        await page.goto(`${base()}/parts?category=none`);
        await page.getByText('No rows match this filter.').waitFor();
        await page.goto(partUrl);
        const stock = page.locator('[data-branch-stock=DOH]');
        const receive = async (q, c, ref) => {
          const f = page.getByRole('form', { name: 'Receive stock DOH' });
          await f.getByLabel(/^Quantity/).fill(q);
          await f.getByLabel(/^Unit cost/).fill(c);
          await f.getByLabel('Delivery note / supplier invoice no.').fill(ref);
          await f.getByRole('button', { name: 'Receive stock' }).click();
        };
        await receive('20', '8.20', 'DN-501');
        await stock.getByText('20.000 litre').waitFor();
        await receive('10', '9.10', 'DN-502');
        await stock.getByText('30.000 litre').waitFor();
        assert(
          (await stock.innerText()).includes('8.5000') && (await stock.innerText()).includes('255.00'),
          await stock.innerText(),
        );
        const adjust = async (q, reason) => {
          await page.getByText('Adjust after a count').first().click();
          const f = page.getByRole('form', { name: 'Adjust after a count DOH' });
          await f.getByLabel(/^Quantity/).fill(q);
          await f.getByLabel('Reason').fill(reason);
          await f.getByRole('button', { name: 'Adjust after a count' }).click();
          return f;
        };
        await adjust('1.5', 'Spilled during top-up');
        await stock.getByText('28.500 litre').waitFor();
        const f = await adjust('100', 'Counted');
        await f.getByText(/Only 28.500 on hand; stock cannot go below zero/).waitFor();
        await shot('part-stock-en');
        await page.goto(`${base()}/stock`);
        const rec = page.locator('[data-reconciliation]');
        await rec.getByText('Matches the ledger').waitFor();
        assert((await rec.innerText()).includes('242.25'), await rec.innerText());

        // Parts on a job (T-75): the owner's selling price, the two accounts, reserve, quote line.
        await page.goto(`${base()}/accounts`);
        for (const [code, name, type] of [
          ['5000', 'Cost of parts sold', 'expense'],
          ['4100', 'Parts revenue', 'revenue'],
        ]) {
          await addAccount(code, name, type, 'posting');
          await page.getByRole('cell', { name, exact: true }).waitFor();
        }
        await page.goto(`${base()}/settings/posting`);
        const ps2 = page.getByRole('form', { name: 'Posting accounts' });
        await ps2.locator('select[name=cogsAccountId]').selectOption({ label: '5000 — Cost of parts sold' });
        await ps2
          .locator('select[name=partsRevenueAccountId]')
          .selectOption({ label: '4100 — Parts revenue' });
        await ps2.getByRole('button', { name: 'Save' }).click();
        await page.waitForLoadState('networkidle');
        await page.goto(`${base()}/parts?q=oil`);
        await Promise.all([
          page.waitForURL(/\/parts\/[0-9a-f-]{36}$/),
          page.getByRole('link', { name: 'OIL-5W30' }).click(),
        ]);
        const price = page.getByRole('form', { name: 'Selling price' });
        await price.getByLabel(/^Selling price/).fill('12.50');
        await price.getByRole('button', { name: 'Save' }).click();
        await page.locator('[data-sale-price]').getByText('12.50 QAR / litre').waitFor();
        await page.goto(`${base()}/jobs?view=list`);
        await Promise.all([
          page.waitForURL(/\/jobs\/[0-9a-f-]{36}$/),
          page.getByRole('link', { name: `JC-${YEAR}-000002` }).click(),
        ]);
        const reserve = page.getByRole('form', { name: 'Reserve part' });
        await reserve
          .getByLabel('Part (available)')
          .selectOption({ label: 'OIL-5W30 — Engine oil 5W-30 (28.500 litre)' });
        await reserve.getByLabel('Quantity').fill('4');
        await reserve.getByRole('button', { name: 'Reserve part' }).click();
        await page.locator('tr[data-job-part="OIL-5W30"][data-status=reserved]').waitFor();
        const quote = page.locator('section[aria-labelledby=quote-title]');
        await quote.getByRole('button', { name: 'Create quote' }).click();
        await quote.locator('[data-quote-line="2"]').getByText('50.00').waitFor(); // 4 × 12.50
        await shot('job-parts-en');
      },
    );

    await check(
      'Supplier bills: a supplier, a delivery from them, a bill with a price difference, paid; payables and goods received match the ledger',
      async () => {
        await page.goto(`${base()}/accounts`);
        for (const [code, name, type] of [
          ['2100', 'Supplier payables', 'liability'],
          ['5100', 'Purchase price differences', 'expense'],
        ]) {
          await addAccount(code, name, type, 'posting');
          await page.getByRole('cell', { name, exact: true }).waitFor();
        }
        await page.goto(`${base()}/settings/posting`);
        const ps = page.getByRole('form', { name: 'Posting accounts' });
        await ps
          .locator('select[name=payablesAccountId]')
          .selectOption({ label: '2100 — Supplier payables' });
        await ps
          .locator('select[name=priceVarianceAccountId]')
          .selectOption({ label: '5100 — Purchase price differences' });
        await ps.getByRole('button', { name: 'Save' }).click();
        await page.waitForLoadState('networkidle');
        assert((await page.locator('select[name=payablesAccountId]').inputValue()) !== '', 'payables saved');

        await page.goto(`${base()}/suppliers`);
        await page.getByText('No suppliers yet.').waitFor();
        const add = page.getByRole('form', { name: 'Add supplier' });
        await add.getByLabel('Name', { exact: true }).fill('Gulf Parts');
        await add.getByLabel('Payment terms (days)').fill('30');
        await Promise.all([
          page.waitForURL(/\/suppliers\/[0-9a-f-]{36}$/),
          add.getByRole('button', { name: 'Add supplier' }).click(),
        ]);
        const supplierUrl = page.url();

        await page.goto(`${base()}/parts?q=oil`);
        await Promise.all([
          page.waitForURL(/\/parts\/[0-9a-f-]{36}$/),
          page.getByRole('link', { name: 'OIL-5W30' }).click(),
        ]);
        const f = page.getByRole('form', { name: 'Receive stock DOH' });
        await f.locator('select[name=supplierId]').selectOption({ label: 'Gulf Parts' });
        await f.getByLabel(/^Quantity/).fill('5');
        await f.getByLabel(/^Unit cost/).fill('10');
        await f.getByLabel('Delivery note / supplier invoice no.').fill('DN-601');
        await f.getByRole('button', { name: 'Receive stock' }).click();
        await page
          .locator('[data-movement]')
          .first()
          .getByText(/Gulf Parts · DN-601/)
          .waitFor();

        await page.goto(supplierUrl);
        const bill = page.getByRole('form', { name: 'Enter a supplier bill' });
        const row = bill.locator('tr[data-unbilled]').filter({ hasText: 'DN-601' });
        assert(await row.getByRole('checkbox').isChecked(), 'delivery from this supplier is ticked');
        const older = bill.locator('tr[data-unbilled]').filter({ hasText: 'DN-501' });
        assert(
          !(await older.getByRole('checkbox').isChecked()),
          'older delivery without supplier is not ticked',
        );
        await bill.getByLabel('Supplier invoice no.').fill('GP-100');
        await bill.getByLabel('Tax').selectOption('');
        await row.getByRole('textbox').fill('52.00');
        await bill.getByRole('button', { name: 'Post bill' }).click();
        await bill.getByText(/2.00 more than the receipts' value; give the reason/).waitFor();
        await bill.getByLabel('Supplier invoice no.').fill('GP-100');
        await bill.getByLabel('Tax').selectOption('');
        await row.getByRole('checkbox').check();
        await row.getByRole('textbox').fill('52.00');
        await bill.getByLabel('Reason for any difference').fill('Price rise');
        await Promise.all([
          page.waitForURL(/\/supplier-bills\/[0-9a-f-]{36}$/),
          bill.getByRole('button', { name: 'Post bill' }).click(),
        ]);
        await page.locator('[data-bill-total="52.00"]').waitFor();
        await page.getByText('Open', { exact: true }).first().waitFor();
        await shot('supplier-bill-en');
        const pay = page.getByRole('form', { name: 'Pay supplier' });
        await pay.getByLabel('Method').selectOption('cash');
        await pay.getByRole('button', { name: 'Pay supplier' }).click();
        await page.locator('[data-supplier-payment]').first().waitFor();
        await pay.waitFor({ state: 'detached' }); // nothing left to pay

        await page.goto(`${base()}/supplier-bills?status=all`);
        await page.locator('tr[data-bill]').filter({ hasText: 'GP-100' }).getByText('Paid').waitFor();
        await page.locator('[data-reconciled=true]').waitFor();
        await page.getByText('Matches the ledger').waitFor();
      },
    );

    await check(
      'Special order: after authorisation, order a part the branch has too little of; the delivery reserves it for the job',
      async () => {
        await page.goto(`${base()}/jobs?view=list`);
        await Promise.all([
          page.waitForURL(/\/jobs\/[0-9a-f-]{36}$/),
          page.getByRole('link', { name: `JC-${YEAR}-000002` }).click(),
        ]);
        const job2 = page.url();
        assert(
          (await page.getByRole('form', { name: 'Order part' }).count()) === 0,
          'order offered before authorisation',
        );
        await page
          .getByRole('form', { name: 'Check-in inspection' })
          .getByRole('button', { name: 'Save inspection' })
          .click();
        await page.getByText('Recorded by: E2E Owner').waitFor();
        await page.getByRole('button', { name: 'Record authorisation', exact: true }).first().click();
        await page.locator('main').getByText('Approved', { exact: true }).first().waitFor();
        const order = page.getByRole('form', { name: 'Order part' });
        const oil = await order
          .locator('select[name=partId] option', { hasText: 'OIL-5W30' })
          .getAttribute('value');
        await order.getByLabel('Part (available now)').selectOption(oil);
        await order.getByLabel('Quantity').fill('100');
        await order.locator('select[name=supplierId]').selectOption({ label: 'Gulf Parts' });
        await order.getByLabel('Supplier order ref.').fill('PO-1');
        await order.getByRole('button', { name: 'Order part' }).click();
        const row = page.locator('tr[data-job-part="OIL-5W30"][data-status=ordered]');
        await row.getByText(/Gulf Parts · PO-1/).waitFor();
        await shot('special-order-en');

        await page.goto(`${base()}/special-orders`);
        await page
          .locator('tr[data-special-order="OIL-5W30"][data-status=ordered]')
          .getByText(`JC-${YEAR}-000002`)
          .waitFor();

        await page.goto(`${base()}/parts?q=oil`);
        await Promise.all([
          page.waitForURL(/\/parts\/[0-9a-f-]{36}$/),
          page.getByRole('link', { name: 'OIL-5W30' }).click(),
        ]);
        const f = page.getByRole('form', { name: 'Receive stock DOH' });
        await f.locator('select[name=supplierId]').selectOption({ label: 'Gulf Parts' });
        await f.getByLabel(/^Quantity/).fill('100');
        await f.getByLabel(/^Unit cost/).fill('9');
        await f.getByLabel('Delivery note / supplier invoice no.').fill('DN-700');
        await f.getByRole('button', { name: 'Receive stock' }).click();
        await page
          .locator('[data-movement]')
          .first()
          .getByText(/DN-700/)
          .waitFor();

        await page.goto(job2);
        await page
          .locator('tr[data-job-part="OIL-5W30"][data-status=reserved]')
          .getByText(/arrived/)
          .waitFor();
        await page
          .locator('#timeline-title')
          .locator('xpath=../..')
          .getByText('Ordered part arrived and reserved')
          .waitFor();
        await page.goto(`${base()}/special-orders`);
        await page.getByText('No parts are on order.').waitFor();
      },
    );

    await check(
      'Stock transfer: a second branch, the transit account, send oil from DOH, confirm arrival; stock value matches the ledger',
      async () => {
        await page.goto(`${base()}/branches`);
        await page.getByLabel('Code').fill('WAK');
        await page.getByLabel('Name', { exact: true }).fill('Wakra workshop');
        await Promise.all([
          page.waitForLoadState('networkidle'),
          page.getByRole('button', { name: 'Create' }).click(),
        ]);
        await page.getByRole('cell', { name: 'Wakra workshop' }).waitFor();
        await page.goto(`${base()}/accounts`);
        await addAccount('1410', 'Stock in transit', 'asset', 'posting');
        await page.getByRole('cell', { name: 'Stock in transit', exact: true }).waitFor();
        await page.goto(`${base()}/settings/posting`);
        const ps = page.getByRole('form', { name: 'Posting accounts' });
        await ps.locator('select[name=transitAccountId]').selectOption({ label: '1410 — Stock in transit' });
        await ps.getByRole('button', { name: 'Save' }).click();
        await page.waitForLoadState('networkidle');
        assert((await page.locator('select[name=transitAccountId]').inputValue()) !== '', 'transit saved');

        await page.goto(`${base()}/transfers`);
        const send = page.getByRole('form', { name: 'Send stock' });
        await send.getByLabel('To branch').selectOption({ label: 'WAK' });
        const oil = await send
          .locator('select[name=part0] option', { hasText: 'OIL-5W30' })
          .getAttribute('value');
        await send.getByLabel('SKU 1').selectOption(oil);
        await send.getByLabel('Quantity 1').fill('2');
        await Promise.all([
          page.waitForURL(/\/transfers\/[0-9a-f-]{36}$/),
          send.getByRole('button', { name: 'Send stock' }).click(),
        ]);
        await page.locator('[data-transfer-status=in_transit]').waitFor();
        await page.locator('tr[data-transfer-line="OIL-5W30"]').waitFor();
        await shot('transfer-en');
        await page
          .getByRole('form', { name: 'Confirm arrival' })
          .getByRole('button', { name: 'Confirm arrival' })
          .click();
        await page.locator('[data-transfer-status=received]').waitFor();
        await page.goto(`${base()}/parts?q=oil`);
        await Promise.all([
          page.waitForURL(/\/parts\/[0-9a-f-]{36}$/),
          page.getByRole('link', { name: 'OIL-5W30' }).click(),
        ]);
        await page.locator('[data-branch-stock=WAK]').getByText('2.000 litre').waitFor();
        await page.goto(`${base()}/stock`);
        await page.locator('[data-reconciliation]').getByText('Matches the ledger').waitFor();
      },
    );

    await check(
      'Reports: catalog by area; profit and loss with comparison; balance sheet balances; receivables and payables match the ledger',
      async () => {
        await page.goto(`${base()}/reports`);
        for (const key of ['pl', 'bs', 'tb', 'ar', 'ap', 'stock', 'supplierBills'])
          await page.locator(`a[data-report="${key}"]`).waitFor();
        await Promise.all([
          page.waitForURL(/\/reports\/profit-and-loss/),
          page.locator('a[data-report="pl"]').click(),
        ]);
        await page.getByRole('heading', { name: 'Profit and loss', exact: true }).waitFor();
        await page.locator('[data-result="Net profit"]').waitFor();
        await page.getByRole('columnheader', { name: 'Previous period' }).waitFor();
        await shot('report-pl-en');
        await page.goto(`${base()}/reports/balance-sheet`);
        await page.locator('[data-balanced=true]').waitFor();
        await page.goto(`${base()}/reports/receivables`);
        await page.locator('[data-reconciled=true]').waitFor();
        await page.goto(`${base()}/reports/payables`);
        await page.locator('[data-reconciled=true]').waitFor();
        // R2a analytics.
        await page.goto(`${base()}/reports/sales`);
        await page.getByRole('heading', { name: 'Sales', exact: true }).waitFor();
        await page.locator('[data-other-revenue]').waitFor();
        await shot('report-sales-en');
        await page.goto(`${base()}/reports/operations`);
        await page.getByRole('heading', { name: 'Workshop operations', exact: true }).waitFor();
        await page.goto(`${base()}/reports/customers`);
        await page.getByRole('heading', { name: 'Customers', exact: true }).waitFor();
        await page.goto(`${base()}/reports/stock-movement`);
        await page.locator('tr[data-stock-part="OIL-5W30"]').waitFor();
        await page.locator('[data-reconciled=true]').waitFor();
        // R2b: no account in this company is classed cash/bank, so cash flow asks for it.
        await page.goto(`${base()}/reports/cash-flow`);
        await page.getByText(/No account is classed as cash or bank yet/).waitFor();
        await page.goto(`${base()}/reports/tax`);
        await page.locator('[data-net-tax]').waitFor();
        assert((await page.locator('#output [data-reconciled=true]').count()) === 1, 'output tax reconciled');
      },
    );

    await check(
      'Reports: Excel export from the profit and loss page equals the screen (net profit, About sheet)',
      async () => {
        await page.goto(`${base()}/reports/profit-and-loss`);
        const shown = (await page.locator('[data-result="Net profit"] td').nth(1).innerText()).replace(
          /[^0-9.-]/g,
          '',
        );
        await page.locator('#x-format').selectOption('xlsx');
        await Promise.all([
          page.waitForURL(/\/exports\?new=[0-9a-f-]{36}$/),
          page.getByRole('button', { name: 'Export', exact: true }).click(),
        ]);
        const row = await waitReady();
        const [download] = await Promise.all([
          page.waitForEvent('download'),
          row.getByRole('link', { name: /^Download/ }).click(),
        ]);
        assert(/^profit-and-loss_.+\.xlsx$/.test(download.suggestedFilename()), download.suggestedFilename());
        const ExcelJS = createRequire(join(root, 'apps/api/package.json'))('exceljs');
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.readFile(await download.path());
        assert(wb.getWorksheet('About').getCell('B1').value === 'Profit and loss', 'About sheet');
        const ws = wb.worksheets[0];
        let net;
        ws.eachRow((r) => {
          if (r.getCell(2).value === 'Net profit') net = r.getCell(3).value;
        });
        assert(Number(net) === Number(shown), `file ${net} vs screen ${shown}`);
      },
    );

    await check(
      'Planning: reorder point on a part → low-stock list → dashboard alert; monthly target with pace',
      async () => {
        await page.goto(`${base()}/parts?q=oil`);
        await Promise.all([
          page.waitForURL(/\/parts\/[0-9a-f-]{36}$/),
          page.getByRole('link', { name: 'OIL-5W30' }).click(),
        ]);
        await page.getByText('Set reorder point', { exact: true }).first().click();
        const f = page.getByRole('form', { name: 'Set reorder point DOH' });
        await f.getByLabel(/^Reorder point/).fill('1000');
        await f.getByLabel(/^Usual order/).fill('50');
        await f.getByRole('button', { name: 'Save' }).click();
        await page.locator('[data-reorder=DOH]').getByText('1000.000 litre').first().waitFor();
        await page.goto(`${base()}/reports/low-stock`);
        await page.locator('tr[data-low-stock="OIL-5W30"]').waitFor();
        await shot('report-low-stock-en');
        await page.goto(base());
        await page.locator('a[data-alert^="stock_"]').first().waitFor();
        await page.goto(`${base()}/reports/targets`);
        const tf = page.getByRole('form', { name: 'Set a monthly target' });
        await tf.getByLabel(/^Target/).fill('999999');
        await tf.getByRole('button', { name: 'Save' }).click();
        await page.locator('li[data-target]').first().waitFor();
        await page.locator('[data-pace=behind]').waitFor();
        await shot('report-targets-en');
        await page.goto(base());
        await page.locator('a[data-alert="sales_behind_target"]').waitFor();
        // R3b1: check now records the alert; the bell gets it; switching it off clears it.
        await page.goto(`${base()}/alerts`);
        await page
          .getByRole('form', { name: 'Check now' })
          .getByRole('button', { name: 'Check now' })
          .click();
        await page.locator('tr[data-alert-event="sales_behind_target"][data-status=open]').waitFor();
        await shot('alerts-en');
        // The dispatcher delivers within a few seconds; the inbox does not refresh itself.
        const alertNote = page.getByText(/New alert \(All branches\): Sales behind this month’s target\./);
        for (let i = 0; i < 15; i++) {
          await page.goto(`${base()}/notifications`);
          if (await alertNote.count()) break;
          await page.waitForTimeout(1000);
        }
        await alertNote.first().waitFor();
        await page.goto(`${base()}/alerts`);
        const settings = page.getByRole('form', { name: 'Alert settings' });
        await settings.getByLabel('Sales behind this month’s target').uncheck();
        await settings.getByRole('button', { name: 'Save' }).click();
        await page
          .getByRole('form', { name: 'Check now' })
          .getByRole('button', { name: 'Check now' })
          .click();
        await page.locator('tr[data-alert-event="sales_behind_target"][data-status=resolved]').waitFor();
      },
    );

    await check(
      'Car wash consumables: a service lists what it uses; finishing the wash takes it from stock',
      async () => {
        await page.goto(`${base()}/car-wash/services`);
        const service = page.locator('[data-service="BODY"]');
        await service.locator('summary', { hasText: 'Consumables' }).click();
        const rules = page.getByRole('form', { name: 'Save consumables BODY' });
        await rules.locator('select[name=newSku]').selectOption('OIL-5W30');
        await rules.locator('input[name=newQty]').fill('0.2');
        await rules.getByRole('button', { name: 'Save consumables' }).click();
        await service.locator('[data-service-materials]').getByText('0.2 litre').waitFor();
        await page.goto(`${base()}/car-wash/new`);
        await takeIn(page, { crew: true });
        await page.waitForURL(/car-wash\/orders\/[0-9a-f-]{36}$/);
        const line = page.locator('[data-material="OIL-5W30"]');
        await line.getByText('Leaves stock when washed').waitFor();
        for (const step of ['Start washing', 'Finish washing'])
          await page.getByRole('form', { name: step, exact: true }).getByRole('button').click();
        await line.getByText('Taken from stock').waitFor();
        await line.getByText(/^SM-\d{4}-\d{6}$/).waitFor();
        await page.locator('[data-material-total]').waitFor();
        await shot('wash-materials');
        // The car passes the check and leaves the only station free for what follows.
        await page.getByRole('form', { name: 'Approve', exact: true }).getByRole('button').click();
        await page.locator('[data-event="qc_passed"]').waitFor();
        await page.setViewportSize({ width: 320, height: 700 });
        try {
          await page.goto(`${base()}/car-wash/services`);
          await page.locator('[data-service="BODY"] summary', { hasText: 'Consumables' }).click();
          const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          assert(wide <= 0, `${wide}px of sideways scroll on the services at 320 px`);
        } finally {
          await page.setViewportSize({ width: 1280, height: 900 });
        }
      },
    );

    await check(
      'Car wash bookings: wash hours, a booking, moved, the car arrives as an order, one cancelled',
      async () => {
        const qatar = (ms) => {
          const parts = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Qatar',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            hourCycle: 'h23',
          }).formatToParts(new Date(ms));
          const get = (k) => parts.find((p) => p.type === k).value;
          return {
            date: `${get('year')}-${get('month')}-${get('day')}`,
            minute: Number(get('hour')) * 60 + Number(get('minute')),
          };
        };
        const clock = (m) =>
          `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
        await page.goto(`${base()}/car-wash/bookings`);
        const hours = page.getByRole('form', { name: 'Save hours' });
        await hours.locator('input[name=opens]').fill('00:00');
        await hours.locator('input[name=closes]').fill('23:45');
        await hours.getByRole('button', { name: 'Save hours' }).click();
        const book = page.getByRole('form', { name: 'Book a wash' });
        await book.waitFor();
        const make = async (date, time) => {
          const vehicle = book.locator('select[name=vehicleId]');
          await vehicle.selectOption(
            await vehicle.locator('option').evaluateAll((o) => o.find((x) => x.value)?.value),
          );
          await book.locator('select[name=vehicleClass]').selectOption('suv_small');
          await book.getByLabel(/Body wash/).check();
          await book.locator('input[name=date]').fill(date);
          await book.locator('input[name=time]').fill(time);
          await book.getByRole('button', { name: 'Book a wash' }).click();
          await page.waitForURL(new RegExp(`date=${date}`));
        };
        const tomorrow = qatar(Date.now() + 86_400_000).date;
        await make(tomorrow, '10:00');
        const row = page.locator('[data-booking][data-status=booked]');
        await row.getByText('10:00', { exact: true }).waitFor();
        await row.locator('summary').click();
        const move = page.getByRole('form', { name: /^Move booking / });
        await move.locator('input[name=time]').fill('11:00');
        await move.getByRole('button', { name: 'Move booking' }).click();
        await row.getByText('11:00', { exact: true }).waitFor();
        assert((await page.locator('aside a[aria-current=page]').count()) === 1, 'one menu entry is marked');
        await shot('wash-bookings');
        await page.setViewportSize({ width: 320, height: 700 });
        try {
          await page.reload();
          await row.locator('summary').click();
          const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          assert(wide <= 0, `${wide}px of sideways scroll on the bookings at 320 px`);
        } finally {
          await page.setViewportSize({ width: 1280, height: 900 });
        }
        const cancel = page.getByRole('form', { name: /^Cancel booking / });
        await cancel.locator('input[name=reason]').fill('Customer rang');
        await cancel.getByRole('button', { name: 'Cancel booking' }).click();
        await page.locator('[data-booking][data-status=cancelled]').waitFor();
        // Arrival needs a time still ahead today; in the last hour of the day only the API test covers it.
        const now = qatar(Date.now());
        const next = Math.ceil((now.minute + 5) / 15) * 15;
        if (next <= 23 * 60) {
          await page.goto(`${base()}/car-wash/bookings`);
          await make(now.date, clock(next));
          await page
            .getByRole('form', { name: /^Car arrived / })
            .getByRole('button')
            .click();
          await page.waitForURL(/car-wash\/orders\/[0-9a-f-]{36}$/);
          await page.locator('[data-event="created"]').waitFor();
        } else console.log('    (late at night: arrival not exercised in the browser)');
      },
    );

    await check(
      'Car wash commissions: a rule is added, a completed wash earns, the report shows why',
      async () => {
        await page.goto(`${base()}/car-wash/commissions`);
        const rule = page.getByRole('form', { name: 'Add rule' });
        await rule.locator('input[name=value]').fill('10');
        await rule.getByRole('button', { name: 'Add rule' }).click();
        await page.locator('[data-rule]').getByText('In force').waitFor();
        await page.goto(`${base()}/car-wash/new`);
        await takeIn(page, { crew: true });
        await page.waitForURL(/car-wash\/orders\/[0-9a-f-]{36}$/);
        for (const step of ['Start washing', 'Finish washing', 'Approve'])
          await page.getByRole('form', { name: step, exact: true }).getByRole('button').click();
        const release = page.getByRole('form', { name: 'Release unpaid' });
        await release.getByLabel('Reason').fill('Account customer');
        await release.getByRole('button').click();
        await page.locator('[data-event="released"]').waitFor();
        await page.goto(`${base()}/car-wash/commissions`);
        await page.locator('[data-earning]').first().getByText('3.00 QAR').waitFor();
        await page.locator('[data-commission-total]').getByText('3.00 QAR').waitFor();
        await shot('wash-commissions');
        await page.setViewportSize({ width: 320, height: 700 });
        try {
          await page.reload();
          const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          assert(wide <= 0, `${wide}px of sideways scroll on the commissions at 320 px`);
        } finally {
          await page.setViewportSize({ width: 1280, height: 900 });
        }
      },
    );

    await check(
      'Car wash reports: the old dashboard address lands here, figures, the ledger match, a filter, print and export',
      async () => {
        await page.goto(`${base()}/car-wash/dashboard`);
        await page.waitForURL(/car-wash\/reports/);
        await page.locator('[data-reconciled="true"]').waitFor();
        await page.locator('#by-service [data-row]').first().waitFor();
        await page
          .getByRole('form', { name: 'Export' })
          .getByRole('button', { name: /Export/ })
          .waitFor();
        await shot('wash-reports');
        const service = page.locator('select[name="service"]');
        await service.selectOption({ label: 'Body wash' });
        await page.getByRole('button', { name: 'Apply' }).click();
        await page.getByText('Filtered by service or person').waitFor();
        await page.setViewportSize({ width: 320, height: 700 });
        try {
          for (const path of ['dashboard', 'reports']) {
            await page.goto(`${base()}/car-wash/${path}`);
            await page.getByRole('heading', { level: 1 }).waitFor();
            const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
            assert(wide <= 0, `${wide}px of sideways scroll on the wash ${path} at 320 px`);
          }
        } finally {
          await page.setViewportSize({ width: 1280, height: 900 });
        }
      },
    );

    await check(
      'Car wash offers: proposed by one person, approved by another, used on an order',
      async () => {
        await page.goto(`${base()}/car-wash/offers`);
        const make = page.getByRole('form', { name: 'New offer' });
        await make.getByLabel('Offer name').fill('Half price week');
        await make.getByLabel('Discount %').fill('50');
        await make.getByRole('button', { name: 'Propose offer' }).click();
        const mine = page.locator('li[data-offer="Half price week"]');
        await mine.getByText('Waiting for approval').waitFor();
        assert(
          (await mine.getByRole('button', { name: 'Approve offer' }).count()) === 0,
          'own offer approvable',
        );

        // The second person gets the role for this approval only.
        await page.goto(`${WEB}${staffProfile}`);
        const access = page.locator('#access-title').locator('xpath=../..');
        await access.getByLabel('Role', { exact: true }).selectOption({ label: 'Company administrator' });
        await access.getByRole('button', { name: 'Give a role' }).click();
        const item = access.locator('li', { hasText: 'Company administrator' });
        await item.waitFor();
        try {
          await staffPage.goto(`${base()}/car-wash/offers`);
          const theirs = staffPage.locator('li[data-offer="Half price week"]');
          await theirs.getByRole('button', { name: 'Approve offer' }).click();
          await theirs.getByText('Approved', { exact: true }).waitFor();
        } finally {
          await item.getByRole('button', { name: 'Remove' }).click();
          await page
            .getByRole('dialog', { name: 'Remove this role?' })
            .getByRole('button', { name: 'Remove' })
            .click();
          await item.waitFor({ state: 'detached' });
        }

        await page.goto(`${base()}/car-wash/new`);
        await takeIn(page);
        await page.waitForURL(/car-wash\/orders\/[0-9a-f-]{36}$/);
        await page.getByRole('form', { name: 'Use offer: Half price week' }).getByRole('button').click();
        await page.locator('[data-wash-offers]').getByText('On this order').waitFor();
        await page.locator('[data-wash-discount]').getByText('50%').waitFor();
        await shot('wash-offer-on-order');
        await page.goto(`${base()}/car-wash/offers`);
        await shot('wash-offers');
        await page.setViewportSize({ width: 320, height: 700 });
        try {
          await page.reload();
          const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          assert(wide <= 0, `${wide}px of sideways scroll on the offers at 320 px`);
        } finally {
          await page.setViewportSize({ width: 1280, height: 900 });
        }
      },
    );

    await check('Header New menu and the dashboard’s money owed, on desktop and a phone', async () => {
      await page.goto(base());
      await page.waitForLoadState('networkidle');
      const totals = {};
      for (const key of ['receivables', 'payables']) {
        const row = page.locator(`li[data-owed=${key}]`);
        totals[key] = (await row.locator('.tabular [dir=ltr]').innerText()).trim();
      }
      for (const key of ['receivables', 'payables']) {
        await page.goto(`${base()}/reports/${key}`);
        await page.waitForLoadState('networkidle');
        // With nothing open the report has no table, and the dashboard must then say zero.
        const foot = page.locator('main table tfoot');
        const report = (await foot.count()) ? await foot.first().innerText() : '0.00';
        assert(report.includes(totals[key]), `${key}: dashboard ${totals[key]} is not in ${report}`);
      }
      await page.getByRole('button', { name: 'Start something new' }).click();
      await Promise.all([
        page.waitForURL(/\/jobs\/new/),
        page.getByRole('menuitem', { name: 'New job card' }).click(),
      ]);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`${WEB}/ar/c/${companyId}`);
      await page.waitForLoadState('networkidle');
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      await page.setViewportSize({ width: 1280, height: 900 });
      assert(width <= 390, `the Arabic dashboard is ${width} px wide on a phone`);
    });

    await check('Deleting a role asks first', async () => {
      await page.goto(`${base()}/roles`);
      const form = page.locator('#new-role-title').locator('xpath=../..');
      await form.getByLabel('Code').fill('TEMP_ROLE');
      await form.getByLabel('Name', { exact: true }).fill('Temporary role');
      await form.locator('input[name=permissions][value="accounting.account.read"]').check();
      await Promise.all([
        page.waitForURL(/\/roles\/[0-9a-f-]{36}$/),
        form.getByRole('button', { name: 'New role' }).click(),
      ]);
      await page.getByRole('button', { name: 'Delete role' }).click();
      const ask = page.getByRole('dialog', { name: 'Delete this role?' });
      const r = await new AxeBuilder({ page }).include('[role=dialog]').analyze();
      assert(!r.violations.some((v) => ['serious', 'critical'].includes(v.impact)), 'dialog accessibility');
      await page.keyboard.press('Escape');
      await ask.waitFor({ state: 'detached' });
      await page.getByRole('button', { name: 'Delete role' }).click();
      await Promise.all([
        page.waitForURL(/\/roles(\?|#|$)/),
        ask.getByRole('button', { name: 'Delete role' }).click(),
      ]);
      assert((await page.getByText('Temporary role').count()) === 0, 'role still listed');
    });

    await check('Quick jump: Ctrl+K, type, Enter opens the page', async () => {
      await page.goto(`${base()}/jobs`);
      // The shortcut listener is attached once the page has hydrated.
      await page.getByRole('button', { name: /Quick jump/ }).waitFor();
      await page.waitForLoadState('networkidle');
      await page.keyboard.press('Control+K');
      const box = page.getByRole('combobox', { name: 'Quick jump' });
      await box.fill('trial');
      await page.getByRole('option', { name: /Trial balance/ }).waitFor();
      await Promise.all([page.waitForURL(/\/trial-balance/), box.press('Enter')]);
      await page.getByRole('heading', { name: 'Trial balance', exact: true }).waitFor();
    });

    await check(
      'Accessibility: no serious or critical WCAG 2.2 A/AA violations on key pages (axe)',
      async () => {
        const failures = [];
        for (const path of [
          '',
          'jobs',
          jobUrl.slice(jobUrl.indexOf('/jobs/') + 1),
          'parts',
          'suppliers',
          'supplier-bills?status=all',
          'transfers?status=all',
          'trial-balance',
          'accounts',
          'users',
          'reports',
          'reports/profit-and-loss',
          'reports/receivables',
          'reports/sales',
          'reports/stock-movement',
          'reports/cash-flow',
          'reports/tax',
          'reports/low-stock',
          'reports/targets',
          'alerts',
          'car-wash',
          'car-wash/new',
          'car-wash/bookings',
          'car-wash/history',
          'car-wash/reports',
          'car-wash/setup',
          'car-wash/services',
          'car-wash/offers',
          'car-wash/commissions',
          'car-wash/sheet',
        ]) {
          for (const lang of ['en', 'ar']) {
            await page.goto(`${WEB}/${lang}/c/${companyId}/${path}`);
            await page.waitForLoadState('networkidle');
            const r = await new AxeBuilder({ page })
              .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
              .analyze();
            for (const v of r.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical'))
              failures.push(
                `${lang}/${path || 'dashboard'}: ${v.id} (${v.nodes.length}) ${v.nodes[0]?.target?.join(' ')}`,
              );
          }
        }
        assert(failures.length === 0, failures.join('\n'));
      },
    );

    await check(
      'Deactivate a staff member: access stops at once and the account cannot sign in',
      async () => {
        await page.goto(`${WEB}${staffProfile}`);
        const account = page.locator('#account-title').locator('xpath=../..');
        await account.getByLabel('Reason').fill('Left the shop');
        await account.getByRole('button', { name: 'Deactivate' }).click();
        await page.getByText('Deactivated', { exact: true }).first().waitFor();
        await staffPage.goto(`${base()}/journals`);
        await staffPage.getByText('You do not have permission for this.').waitFor();
        const fresh = await browser.newContext();
        const p2 = await fresh.newPage();
        await p2.goto(`${base()}/journals`);
        if (BUILTIN) {
          // The correct (changed) password: refused because the account is disabled.
          await p2.getByLabel('Username').fill(staffUser);
          await p2.getByLabel('Password', { exact: true }).fill(staffPassword);
          await p2.getByRole('button', { name: 'Sign in' }).click();
          await p2.getByText(/Invalid username or password/).waitFor();
        } else {
          await p2.fill('#username', staffUser);
          // The correct (changed) password: Keycloak refuses because the account is disabled.
          await p2.fill('#password', staffPassword);
          await p2.click('#kc-login');
          await p2
            .getByText(/disabled/i)
            .first()
            .waitFor();
        }
        assert(
          BUILTIN ? new URL(p2.url()).pathname.endsWith('/sign-in') : !p2.url().startsWith(WEB),
          'disabled account was signed in',
        );
        await fresh.close();
        await page.goto(`${base()}/audit`);
        await page.getByText('Left the shop').waitFor();
      },
    );
    await staffContext.close();

    await check('Language switch keeps the current page', async () => {
      await page.goto(`${WEB}/ar/c/${companyId}/journals`);
      await Promise.all([
        page.waitForURL(`${WEB}/en/c/${companyId}/journals`),
        page.getByRole('link', { name: 'English' }).click(),
      ]);
    });

    // E2E_ALL_SCREENS=<dir> (opt-in): a full-page screenshot of every screen in English and Arabic,
    // using the records this run created. Record pages are found from links on the list pages.
    if (process.env.E2E_ALL_SCREENS) {
      await check('All screens: full-page screenshots in English and Arabic', async () => {
        const dir = process.env.E2E_ALL_SCREENS;
        const { mkdir, writeFile } = await import('node:fs/promises');
        await mkdir(dir, { recursive: true });
        const co = `/c/${companyId}`;
        const ROUTES = [
          '',
          'reports',
          'alerts',
          'jobs',
          'jobs/new',
          'jobs/[jobId]',
          'jobs/[jobId]/print',
          'jobs/[jobId]/quotes/[quoteId]/print',
          'jobs/[jobId]/invoices/[invoiceId]/print',
          'appointments',
          'appointments/new',
          'appointments/settings',
          'appointments/[appointmentId]',
          'bays',
          'car-wash/sheet',
          'car-wash',
          'car-wash/new',
          'car-wash/history',
          'car-wash/services',
          'car-wash/setup',
          'car-wash/orders/[orderId]',
          'car-wash/orders/[orderId]/invoice',
          'labour-time',
          'vehicles',
          'vehicles/[vehicleId]',
          'customers',
          'customers/[customerId]',
          'parts',
          'parts/[partId]',
          'stock',
          'special-orders',
          'transfers',
          'transfers/[transferId]',
          'suppliers',
          'suppliers/[supplierId]',
          'supplier-bills',
          'supplier-bills/[billId]',
          'journals',
          'journals/new',
          'journals/[journalId]',
          'accounts',
          'ledger',
          'trial-balance',
          'periods',
          'reports/profit-and-loss',
          'reports/balance-sheet',
          'reports/cash-flow',
          'reports/tax',
          'reports/receivables',
          'reports/payables',
          'reports/sales',
          'reports/customers',
          'reports/operations',
          'reports/stock-movement',
          'reports/low-stock',
          'reports/targets',
          'exports',
          'notifications',
          'search?q=oil',
          'branches',
          'settings/company',
          'settings/tax',
          'settings/posting',
          'settings/pricing',
          'users',
          'users/[userId]',
          'roles',
          'roles/[roleId]',
          'permissions',
          'audit',
        ];
        const links = new Set();
        const collect = async () => {
          for (const h of await page.$$eval('a[href]', (as) => as.map((a) => a.getAttribute('href') ?? '')))
            links.add(h.replace(WEB, '').split('#')[0].split('?')[0]);
        };
        const resolve = (r) => {
          if (!r.includes('[')) return r;
          const re = new RegExp(`^/en${co}/${r.replace(/\[[^\]]+\]/g, '[0-9a-f-]{36}')}$`);
          const hit = [...links].find((h) => re.test(h));
          return hit ? hit.slice(`/en${co}/`.length) : null;
        };
        const visit = async (lang, route) => {
          await page.goto(`${WEB}/${lang}${co}${route ? `/${route}` : ''}`);
          await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
        };
        // Find records: list pages (including "all" views that show finished records), then every
        // record page they lead to (a job → its quote and invoice printouts).
        for (const extra of [
          'transfers?status=all',
          'supplier-bills?status=all',
          'special-orders?status=all',
        ]) {
          await visit('en', extra);
          await collect();
        }
        const recordRes = ROUTES.filter((r) => r.includes('[')).map(
          (r) => new RegExp(`^/en${co}/${r.replace(/\[[^\]]+\]/g, '[0-9a-f-]{36}')}$`),
        );
        const seen = new Set();
        for (let pass = 0; pass < 3; pass++) {
          for (const r of ROUTES.filter((x) => !x.includes('['))) {
            if (pass > 0) break;
            await visit('en', r);
            await collect();
          }
          const records = [...links]
            .filter((h) => !seen.has(h) && recordRes.some((re) => re.test(h)))
            .slice(0, 40);
          for (const h of records) {
            seen.add(h);
            await page.goto(`${WEB}${h}`);
            await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
            await collect();
          }
        }
        const slug = (r) => (r || 'dashboard').replace(/\[([^\]]+)\]/g, '$1').replace(/[/?=]/g, '_');
        const missing = [];
        let n = 0;
        // E2E_SCREENS_VIEWPORT=390x844: phone size, plus a layout audit of every screen (AUDIT.json).
        const [vw, vh] = (process.env.E2E_SCREENS_VIEWPORT ?? '1440x900').split('x').map(Number);
        await page.setViewportSize({ width: vw, height: vh });
        const audit = [];
        const measure = async (p, name) => {
          const r = await p.evaluate(() => {
            const W = window.innerWidth;
            const desc = (e) =>
              `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}.${String(e.className).split(' ').slice(0, 3).join('.')} "${(e.textContent || '').trim().slice(0, 40)}"`;
            const clipped = (e) => {
              for (let a = e.parentElement; a; a = a.parentElement) {
                const o = getComputedStyle(a).overflowX;
                if (o === 'auto' || o === 'scroll' || o === 'hidden' || o === 'clip') return true;
              }
              return false;
            };
            const vis = (e) => {
              const s = getComputedStyle(e);
              const b = e.getBoundingClientRect();
              return s.visibility !== 'hidden' && s.display !== 'none' && b.width > 0 && b.height > 0;
            };
            const all = [...document.body.querySelectorAll('*')].filter(vis);
            const over = all
              .filter((e) => {
                const b = e.getBoundingClientRect();
                return (b.right > W + 2 || b.left < -2) && !clipped(e);
              })
              .filter(
                (e) =>
                  ![...e.children].some(
                    (c) =>
                      vis(c) &&
                      (c.getBoundingClientRect().right > W + 2 || c.getBoundingClientRect().left < -2),
                  ),
              );
            const targets = all.filter((e) =>
              e.matches('a[href],button,select,input:not([type=hidden]),[role=button],summary'),
            );
            const small = targets.filter((e) => {
              const b = e.getBoundingClientRect();
              return b.height < 32 || b.width < 24;
            });
            const tiny = all.filter(
              (e) =>
                [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) &&
                parseFloat(getComputedStyle(e).fontSize) < 12,
            );
            // Text squeezed into a narrow box (letters or words stacked one per line).
            const squeezed = all.filter((e) => {
              if (![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 6))
                return false;
              const b = e.getBoundingClientRect();
              const lh = parseFloat(getComputedStyle(e).lineHeight) || 20;
              return b.width < 72 && b.height > lh * 3.5;
            });
            // Content past the visible edge of a sideways scroll box with no visible cue.
            const cut = [...document.querySelectorAll('*')].filter((e) => {
              const st = getComputedStyle(e);
              if (!(st.overflowX === 'auto' || st.overflowX === 'scroll')) return false;
              return (
                e.scrollWidth > e.clientWidth + 4 &&
                e.getBoundingClientRect().height > 40 &&
                !e.matches('[role=tablist],ul,nav')
              );
            });
            return {
              squeezed: squeezed.length,
              squeezedExamples: squeezed.slice(0, 4).map(desc),
              cutScrollBoxes: cut.length,
              cutExamples: cut.slice(0, 3).map(desc),
              pageOverflowPx: document.documentElement.scrollWidth - W,
              overflowing: over.slice(0, 6).map(desc),
              overflowCount: over.length,
              smallTargets: small.length,
              smallExamples: small.slice(0, 4).map(desc),
              tinyText: tiny.length,
            };
          });
          audit.push({ name, ...r });
        };
        for (const lang of ['en', 'ar']) {
          // Home (company list) and the new-company form are outside the company.
          for (const [name, path] of [
            ['home', ''],
            ['companies_new', '/companies/new'],
          ]) {
            await page.goto(`${WEB}/${lang}${path}`);
            await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
            await measure(page, `${lang}-${name}`);
            await page.screenshot({
              path: join(dir, `${lang}-${name}.jpg`),
              fullPage: true,
              type: 'jpeg',
              quality: 82,
            });
            n++;
          }
          for (const r of ROUTES) {
            const real = resolve(r);
            if (real === null) {
              if (lang === 'en') missing.push(r);
              continue;
            }
            await visit(lang, real);
            await measure(page, `${lang}-${slug(r)}`);
            await page.screenshot({
              path: join(dir, `${lang}-${slug(r)}.jpg`),
              fullPage: true,
              type: 'jpeg',
              quality: 82,
            });
            n++;
          }
        }
        // The sign-in page, in a browser that is not signed in.
        for (const lang of ['en', 'ar']) {
          const anon = await browser.newContext({
            locale: lang === 'ar' ? 'ar' : 'en-GB',
            viewport: { width: vw, height: vh },
          });
          const p = await anon.newPage();
          await p.goto(`${WEB}/${lang}${co}`);
          await p.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
          await measure(p, `${lang}-sign_in`);
          await p.screenshot({
            path: join(dir, `${lang}-sign_in.jpg`),
            fullPage: true,
            type: 'jpeg',
            quality: 82,
          });
          n++;
          await anon.close();
        }
        await writeFile(join(dir, 'AUDIT.json'), JSON.stringify(audit, null, 1));
        await writeFile(join(dir, 'MISSING.txt'), missing.length ? `${missing.join('\n')}\n` : 'none\n');
        console.log(
          `      ${n} screenshots in ${dir}; record pages without a record in this run: ${missing.join(', ') || 'none'}`,
        );
        await page.setViewportSize({ width: 1280, height: 900 });
      });
    }

    await check('Switch user: both sessions end and the sign-in form opens for the next person', async () => {
      await page.goto(`${WEB}/en/c/${companyId}`);
      await page.getByRole('button', { name: /^Profile and settings/ }).click();
      await Promise.all([
        page.waitForURL((u) => atSignIn(u.toString())),
        page.getByRole('button', { name: 'Switch user' }).click(),
      ]);
      // A fresh sign-in form (not a silent sign-in back to the same person).
      if (BUILTIN) await page.waitForSelector('form[data-signin-step="password"]', { timeout: 15000 });
      else {
        await page.waitForSelector('#username', { timeout: 15000 });
        assert(new URL(page.url()).searchParams.get('prompt') === 'login', page.url());
      }
      const cookies = await context.cookies(WEB);
      assert(!cookies.some((c) => c.name.startsWith('erp_session.')), 'session cookie still present');
      // The next person signs in normally (here the owner again, with password and code).
      await signIn(page, {
        username,
        password: ownerPassword,
        totpSecret: ownerTotp,
        done: (u) => u.startsWith(`${WEB}/en`),
      });
      await page.getByRole('button', { name: 'Profile and settings: E2E Owner' }).waitFor();
    });

    await check('Sign out ends the ERP and the sign-in session', async () => {
      await page.goto(`${WEB}/en/c/${companyId}`);
      await page.getByRole('button', { name: /^Profile and settings/ }).click();
      await Promise.all([
        page.waitForURL((u) => u.toString().startsWith(WEB) && !u.toString().includes('/c/')),
        page.getByRole('button', { name: 'Sign out' }).click(),
      ]);
      await page.waitForLoadState('networkidle');
      const cookies = await context.cookies(WEB);
      assert(!cookies.some((c) => c.name.startsWith('erp_session.')), 'session cookie still present');
      await page.goto(`${WEB}/en/c/${companyId}/journals`);
      // A fresh login form (not a silent SSO redirect back) proves the sign-in session ended.
      await page.waitForSelector(BUILTIN ? 'form[data-signin-step="password"]' : '#username', {
        timeout: 15000,
      });
    });

    await check('Sign-out cannot be triggered cross-site (Origin check)', async () => {
      const r = await fetch(`${WEB}/session/logout`, {
        method: 'POST',
        headers: { origin: 'https://evil.test' },
        redirect: 'manual',
      });
      assert(r.status === 403, `HTTP ${r.status}`);
    });

    await check('Open redirect via returnTo is refused', async () => {
      const r = await fetch(`${WEB}/session/login?returnTo=${encodeURIComponent('//evil.test/x')}`, {
        redirect: 'manual',
      });
      assert(r.status === 303, `HTTP ${r.status}`);
      const location = r.headers.get('location');
      if (BUILTIN) {
        // The unsafe target is replaced by the home page before it reaches the sign-in page.
        assert(location === `${WEB}/en/sign-in?returnTo=%2F`, location);
      } else {
        // The return path is stored sealed; the only redirect goes to Keycloak.
        assert(location.startsWith(`${ISSUER}/`), location);
      }
    });

    await check('No uncaught page errors', async () => {
      assert(pageErrors.length === 0, pageErrors.join('; '));
    });
  } finally {
    await browser.close();
  }
}

main()
  .catch((err) => {
    results.push({ name: 'harness', ok: false });
    console.error(err);
  })
  .finally(() => {
    for (const c of children) {
      c.stopping = true;
      c.kill('SIGTERM');
    }
    const failed = results.filter((r) => !r.ok);
    if (process.env.E2E_LOG_DIR) {
      mkdirSync(process.env.E2E_LOG_DIR, { recursive: true });
      for (const c of children)
        writeFileSync(
          join(process.env.E2E_LOG_DIR, `${c.spawnargs.includes('start') ? 'web' : 'api'}.log`),
          c.logs(),
        );
    }
    if (failed.length)
      for (const c of children)
        console.error(`--- ${c.spawnargs.slice(-3).join(' ')} log tail ---\n${c.logs().slice(-1500)}`);
    console.log(`\n${results.length - failed.length}/${results.length} web end-to-end checks passed`);
    setTimeout(() => process.exit(failed.length ? 1 : 0), 500);
  });
