/**
 * Captures the real Auto360 screens used in the campaign, from the local app signed in through demo
 * mode to the synthetic company "Gulf Auto Care (demo data)". Nothing is drawn or edited: each
 * picture is the page's main content, and the pins' positions are the real elements' boxes.
 * Needs the app running (pnpm start:local). Run from the repository root:
 *   node marketing/interactive-video/scripts/capture.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const { chromium } = require(require.resolve('playwright', { paths: [root] }));

const BASE = process.env.CAMPAIGN_APP_URL ?? 'http://localhost:3001';
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE))
  throw new Error('Capture only from an app on this PC');
const OUT = path.join(root, 'apps/web-erp/public/campaign/shots');
const MANIFEST = path.join(root, 'apps/web-erp/src/campaign/shots.json');
const SIZES = {
  wide: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.5, height: 800 },
  tall: { viewport: { width: 430, height: 760 }, deviceScaleFactor: 2, height: 760 },
};

/** page: path under the company; pins: id → selector of the real element the pin sits on. */
/** A pin sits beside a line of text, or on the top corner of a card, so it covers nothing. */
const beside = (selector) => ({ selector, at: 'beside' });
const corner = (selector) => ({ selector, at: 'corner' });
const REVENUE = 'main >> text=/^(Revenue|الإيرادات)$/';
const PARTS = 'main h2:text-matches("^(Parts|القطع)$")';
const SCREENS = [
  {
    id: 'dashboard',
    page: '?from=FROM&to=TO',
    scroll: { wide: { to: REVENUE, above: 60 }, tall: { to: REVENUE, above: 90 } },
    pins: { main: beside(REVENUE) },
  },
  { id: 'reports', page: '/reports', pins: { main: corner('main a[href*="/reports/"]') } },
  { id: 'trial', page: '/trial-balance', pins: { main: beside('main h1') } },
  {
    id: 'jobs',
    page: '/jobs',
    scroll: { tall: { to: '[data-jobs-shown]', above: 130 } },
    pins: { main: beside('[data-jobs-shown]') },
  },
  { id: 'job', page: 'JOB', pins: { main: beside('[data-job-category-value]') } },
  {
    id: 'jobParts',
    page: 'JOB',
    tallViewport: { width: 600, height: 1060 },
    scroll: { wide: { to: PARTS, above: 30 }, tall: { to: PARTS, above: 30 } },
    pins: { main: beside(PARTS) },
  },
  {
    id: 'appointments',
    page: '/appointments?date=NEXT',
    scroll: { tall: { to: '[data-week-day]', above: 70 } },
    pins: { main: corner('[data-week-day][aria-current=date]') },
  },
  {
    id: 'parts',
    page: '/parts',
    scroll: { tall: { to: 'main table', above: 250 } },
    pins: { main: beside(PARTS) },
  },
  { id: 'stock', page: '/stock', pins: { main: beside('main h2') } },
  { id: 'bills', page: '/supplier-bills', pins: { main: beside('main h2') } },
];

async function signIn(page) {
  await page.goto(`${BASE}/en/sign-in`, { waitUntil: 'networkidle' });
  const f = page.locator('[data-demo-switch]');
  const option = f.locator('option', { hasText: 'Owner Local' });
  await f.locator('select').selectOption(await option.getAttribute('value'));
  await Promise.all([page.waitForURL((u) => !u.pathname.endsWith('/sign-in')), f.locator('button').click()]);
}

(async () => {
  const browser = await chromium.launch();
  const manifest = {
    capturedFrom: 'Gulf Auto Care (demo data)',
    capturedOn: new Date().toISOString().slice(0, 10),
    shots: {},
  };
  // The dashboard shows completed months only: a month a few days old compares misleadingly.
  const lastMonth = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 1, 1))
    .toISOString()
    .slice(0, 7);
  const next = new Date(Date.now() + 86_400_000);
  while (next.getUTCDay() === 5) next.setUTCDate(next.getUTCDate() + 1);
  for (const [size, s] of Object.entries(SIZES)) {
    const context = await browser.newContext({
      viewport: s.viewport,
      deviceScaleFactor: s.deviceScaleFactor,
    });
    const page = await context.newPage();
    await signIn(page);
    await context.addCookies([{ name: 'erp_theme', value: 'ivory', url: BASE }]);
    await page.goto(`${BASE}/en`, { waitUntil: 'networkidle' });
    const href = await page
      .locator('main a[href*="/c/"]', { hasText: /Gulf Auto Care/ })
      .first()
      .getAttribute('href');
    const company = href.match(/\/c\/([^/?]+)/)[1];
    for (const locale of ['en', 'ar']) {
      // The demo job shown: a delivered one, so its parts, invoice and history are filled in.
      await page.goto(`${BASE}/${locale}/c/${company}/jobs?view=list&show=delivered`, {
        waitUntil: 'networkidle',
      });
      const job = await page
        .locator(`main a[href*="/c/${company}/jobs/"]:not([href*="categories"]):not([href*="/new"])`)
        .first()
        .getAttribute('href');
      fs.mkdirSync(path.join(OUT, locale), { recursive: true });
      for (const screen of SCREENS) {
        const url =
          screen.page === 'JOB'
            ? `${BASE}${job}`
            : `${BASE}/${locale}/c/${company}${screen.page
                .replace('NEXT', next.toISOString().slice(0, 10))
                .replace('FROM', lastMonth.slice(0, 5) + '01')
                .replace('TO', lastMonth)}`;
        // Wide tables need a little more room than a phone to stay readable.
        const viewport = (size === 'tall' && screen.tallViewport) || s.viewport;
        await page.setViewportSize(viewport);
        const res = await page.goto(url, { waitUntil: 'networkidle' });
        if (!res.ok()) throw new Error(`${url} answered ${res.status()}`);
        await page.waitForTimeout(900); // charts draw after load
        const main = page.locator('main').first();
        let offset = 0;
        const scroll = screen.scroll?.[size];
        if (scroll) {
          const target = page.locator(scroll.to).first();
          if (!(await target.count()))
            throw new Error(`${screen.id} (${locale}, ${size}): section not found`);
          const tb = await target.boundingBox();
          const mb = await main.boundingBox();
          offset = Math.max(0, tb.y - mb.y - scroll.above);
        }
        const box = await main.evaluate((el) => {
          const r = el.getBoundingClientRect();
          return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: el.scrollHeight };
        });
        const clip = {
          x: box.x,
          y: box.y + offset,
          width: box.width,
          height: Math.min(viewport.height, box.height - offset),
        };
        const pins = {};
        for (const [id, pin] of Object.entries(screen.pins)) {
          const el = page.locator(pin.selector).first();
          if (!(await el.count())) continue;
          const r = await el.evaluate((n, at) => {
            const rtl = document.documentElement.dir === 'rtl';
            let b = n.getBoundingClientRect();
            if (at === 'beside') {
              // The width of the words themselves, not of the block that holds them.
              const range = document.createRange();
              range.selectNodeContents(n);
              b = range.getBoundingClientRect();
            }
            const gap = at === 'beside' ? 24 : -2;
            return {
              x: (rtl ? b.left - gap : b.right + gap) + scrollX,
              y: (at === 'beside' ? b.top + b.height / 2 : b.top) + scrollY,
            };
          }, pin.at);
          const x = (r.x - clip.x) / clip.width;
          const y = (r.y - clip.y) / clip.height;
          if (x > 0 && x < 1 && y > 0 && y < 1) pins[id] = { x: +x.toFixed(3), y: +y.toFixed(3) };
          else console.warn(`  pin outside the picture: ${screen.id} ${locale} ${size}`);
        }
        const file = `${locale}/${screen.id}-${size}.jpg`;
        await page.screenshot({
          path: path.join(OUT, file),
          type: 'jpeg',
          quality: 82,
          clip,
          fullPage: true,
        });
        manifest.shots[`${screen.id}.${locale}.${size}`] = {
          src: `/campaign/shots/${file}`,
          width: Math.round(clip.width),
          height: Math.round(clip.height),
          pins,
        };
        console.log(file, Math.round(clip.width), Math.round(clip.height), Object.keys(pins).join(','));
      }
    }
    await context.close();
  }
  fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
  await browser.close();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
