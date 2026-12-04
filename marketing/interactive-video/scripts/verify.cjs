/**
 * Browser checks of the interactive film against the running app (pnpm start:local) with demo mode
 * on: all three paths on desktop and phone, every link target, controls, keyboard, reduced motion,
 * picture failure, Arabic, and an automated accessibility scan. Saves screenshots to outputs/.
 *   node marketing/interactive-video/scripts/verify.cjs
 */
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const { chromium } = require(require.resolve('playwright', { paths: [root] }));
const { default: AxeBuilder } = require(require.resolve('@axe-core/playwright', { paths: [root] }));

const BASE = process.env.CAMPAIGN_APP_URL ?? 'http://localhost:3001';
const SHOTS = path.resolve(__dirname, '../outputs/screenshots');
fs.mkdirSync(SHOTS, { recursive: true });
const SIZES = { desktop: { width: 1360, height: 860 }, phone: { width: 360, height: 740 } };
const JOURNEYS = {
  workshop: { cta: 'jobs', path: /\/c\/[0-9a-f-]{36}\/jobs$/ },
  stock: { cta: 'parts', path: /\/c\/[0-9a-f-]{36}\/parts$/ },
  overview: { cta: 'dashboard', path: /\/c\/[0-9a-f-]{36}$/ },
};
const results = [];
const assert = (ok, message) => {
  if (!ok) throw new Error(message);
};

async function check(name, fn) {
  try {
    await fn();
    results.push(true);
    console.log(`  ✓ ${name}`);
  } catch (e) {
    results.push(false);
    console.log(`  ✘ ${name}: ${e.message.split('\n')[0]}`);
  }
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const open = async (size, options = {}) => {
    const context = await browser.newContext({
      viewport: SIZES[size],
      hasTouch: size === 'phone',
      ...options,
    });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    return { context, page };
  };
  const film = (page) => page.locator('section[data-phase]');
  const phase = (page, p) => page.locator(`section[data-phase="${p}"]`).waitFor();
  const scrub = async (page, ms) =>
    page.getByRole('slider', { name: /Film position|موضع الفيلم/ }).fill(String(ms));
  const toChoice = async (page, locale = 'en') => {
    await page.goto(`${BASE}/${locale}/experience`, { waitUntil: 'networkidle' });
    await page.locator('[data-poster] button').first().click();
    await phase(page, 'intro');
    await scrub(page, 7900);
    await phase(page, 'choice');
  };
  const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  const axe = async (page) => {
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    assert(
      !r.violations.length,
      `axe: ${r.violations.map((v) => `${v.id} ${v.nodes[0].target}`).join('; ')}`,
    );
  };

  for (const size of Object.keys(SIZES)) {
    for (const locale of ['en', 'ar']) {
      const { context, page } = await open(size);
      const shot = (n) => page.screenshot({ path: `${SHOTS}/${size}-${locale}-${n}.png` });
      await check(`${size} ${locale}: poster waits for the viewer, nothing plays by itself`, async () => {
        await page.goto(`${BASE}/${locale}/experience`, { waitUntil: 'networkidle' });
        await page.waitForTimeout(800);
        assert((await film(page).getAttribute('data-playing')) === 'false', 'it autoplayed');
        assert((await overflow(page)) <= 0, 'sideways overflow');
        await shot('1-poster');
        await axe(page);
      });
      await check(`${size} ${locale}: the question comes after 8 s and does not dismiss itself`, async () => {
        await page.locator('[data-poster] button').first().click();
        await page.locator('[data-scene="hook"]').waitFor();
        await page.waitForTimeout(2900);
        await shot('2-hook');
        await phase(page, 'choice'); // real time: the rest of the introduction
        await page.waitForTimeout(3000);
        assert((await film(page).getAttribute('data-phase')) === 'choice', 'the choice went away');
        assert((await page.locator('[data-choose]').count()) === 3, 'three choices');
        for (const b of await page.locator('[data-choose]').all())
          assert((await b.boundingBox()).height >= 44, 'small choice target');
        assert((await overflow(page)) <= 0, 'sideways overflow');
        await shot('3-choice');
        await axe(page);
      });
      for (const [journey, want] of Object.entries(JOURNEYS)) {
        await check(
          `${size} ${locale}: ${journey} plays its own scenes and ends with its own button`,
          async () => {
            if ((await film(page).getAttribute('data-phase')) !== 'choice')
              await page.locator('[data-end] button').nth(1).click();
            await page.locator(`[data-choose="${journey}"]`).click();
            await page.locator(`[data-scene="${journey}-a"]`).waitFor();
            await page.waitForTimeout(1300);
            await shot(`4-${journey}`);
            for (const [ms, scene] of [
              [4000, `${journey}-b`],
              [8000, `${journey}-c`],
              [11500, 'connected-a'],
            ]) {
              await scrub(page, ms);
              await page.locator(`[data-scene="${scene}"]`).waitFor();
            }
            await page.waitForTimeout(700);
            if (journey === 'workshop') await shot('5-connected');
            await scrub(page, 19500);
            await page.locator('[data-end]').waitFor();
            assert(
              (await page.locator('[data-end] [data-cta]').getAttribute('data-cta')) === want.cta,
              'wrong button',
            );
            assert((await overflow(page)) <= 0, 'sideways overflow');
            await page.waitForTimeout(900);
            await shot(`6-end-${journey}`);
          },
        );
      }
      await check(`${size} ${locale}: accessibility while a scene is paused`, async () => {
        await page.locator('[data-end] button').nth(1).click();
        await page.locator('[data-choose="stock"]').click();
        await page.locator('[data-play]').click();
        await axe(page);
      });
      await context.close();
    }
  }

  for (const size of Object.keys(SIZES)) {
    const { context, page } = await open(size);
    await check(`${size}: pause, play, restart, captions, transcript, change choice, skip link`, async () => {
      await toChoice(page);
      await page.locator('[data-choose="workshop"]').click();
      await page.waitForTimeout(600);
      await page.locator('[data-play]').click();
      const at = await page.locator('[data-clock]').innerText();
      await page.waitForTimeout(1300);
      assert((await page.locator('[data-clock]').innerText()) === at, 'clock moved while paused');
      assert(await page.locator('[data-caption]').isVisible(), 'no caption');
      await page.getByRole('button', { name: 'Captions' }).click();
      assert((await page.locator('[data-caption]').count()) === 0, 'caption still shown');
      await page.getByRole('button', { name: 'Captions' }).click();
      await page.getByRole('button', { name: 'Transcript' }).click();
      assert((await page.locator('[data-transcript] li').count()) >= 6, 'transcript');
      await page.getByRole('button', { name: 'Transcript' }).click();
      await scrub(page, 9000);
      await page.getByRole('button', { name: 'Restart' }).click();
      await page.locator('[data-scene="workshop-a"]').waitFor();
      assert(
        (await page.locator('[data-skip]').getAttribute('href')) === '/en/experience/open/jobs',
        'skip link',
      );
      await page.locator('[data-change]').click();
      await phase(page, 'choice');
      assert(
        (await page.locator('[data-choose="workshop"]').getAttribute('aria-pressed')) === 'true',
        'selected state',
      );
      await page.getByRole('button', { name: 'Watch the full film' }).first().click();
      await phase(page, 'full');
      await scrub(page, 29000);
      assert(
        (await page.locator('[data-end] [data-cta]').getAttribute('data-cta')) === 'home',
        'full film button',
      );
    });
    await check(`${size}: a hotspot pauses the film, explains and links to the screen`, async () => {
      await toChoice(page);
      await page.locator('[data-choose="stock"]').click();
      const pin = page.locator('[data-hotspot="parts"]');
      await pin.waitFor();
      const box = await pin.boundingBox();
      assert(box.width >= 43 && box.height >= 43, `pin ${box.width}px`);
      await pin.click({ force: true });
      await page.locator('[data-hotcard]').waitFor();
      assert((await film(page).getAttribute('data-playing')) === 'false', 'still playing');
      await page.screenshot({ path: `${SHOTS}/${size}-en-7-hotspot.png` });
      assert(
        (await page.locator('[data-hotcard] a').getAttribute('href')) === '/en/experience/open/parts',
        'link',
      );
      await page.keyboard.press('Escape');
      await page.locator('[data-hotcard]').waitFor({ state: 'detached' });
    });
    await context.close();
  }

  await check('keyboard only: Enter and Space start the film and choose a path', async () => {
    const { context, page } = await open('desktop');
    await page.goto(`${BASE}/en/experience`, { waitUntil: 'networkidle' });
    await page.locator('[data-poster] button').first().focus();
    await page.keyboard.press('Enter');
    await phase(page, 'intro');
    await scrub(page, 7900);
    await phase(page, 'choice');
    assert(
      await page.evaluate(() => document.activeElement?.tagName === 'H2'),
      'focus not moved to the question',
    );
    await page.keyboard.press('Tab');
    await page.keyboard.press('Space');
    await phase(page, 'journey');
    assert(await page.evaluate(() => document.activeElement?.hasAttribute('data-play')), 'focus not on play');
    await page.keyboard.press('Space');
    assert((await film(page).getAttribute('data-playing')) === 'false', 'Space did not pause');
    await context.close();
  });

  await check('reduced motion: no autoplay and the pictures do not move', async () => {
    const { context, page } = await open('desktop', { reducedMotion: 'reduce' });
    await toChoice(page);
    await page.locator('[data-choose="overview"]').click();
    const img = page.locator('[data-scene="overview-a"] img');
    await img.waitFor();
    const a = await img.boundingBox();
    await page.waitForTimeout(1500);
    const b = await img.boundingBox();
    assert(Math.abs(a.y - b.y) < 0.5 && Math.abs(a.width - b.width) < 0.5, 'picture moved');
    await context.close();
  });

  await check('a picture that fails to load pauses the film and offers retry and the product', async () => {
    const { context, page } = await open('phone');
    await page.route('**/campaign/shots/**/parts-*.jpg', (r) => r.abort());
    await toChoice(page);
    await page.locator('[data-choose="stock"]').click();
    await page.locator('[data-fallback]').waitFor();
    assert((await film(page).getAttribute('data-playing')) === 'false', 'still playing');
    await page.screenshot({ path: `${SHOTS}/phone-en-8-fallback.png` });
    await page.unroute('**/campaign/shots/**/parts-*.jpg');
    await page.getByRole('button', { name: 'Try again' }).click();
    await page.locator('[data-fallback]').waitFor({ state: 'detached' });
    await context.close();
  });

  const targets = {
    home: /\/c\/[0-9a-f-]{36}$/,
    dashboard: JOURNEYS.overview.path,
    reports: /\/reports$/,
    trial: /\/trial-balance$/,
    jobs: JOURNEYS.workshop.path,
    appointments: /\/appointments$/,
    parts: JOURNEYS.stock.path,
    stock: /\/stock$/,
    bills: /\/supplier-bills$/,
  };
  await check('every film link signs in through demo mode and opens its real screen', async () => {
    const { context, page } = await open('desktop');
    // First link from signed out: sign-in must come back to the linked screen.
    await page.goto(`${BASE}/en/experience/open/parts`, { waitUntil: 'networkidle' });
    assert(page.url().includes('/sign-in'), `expected sign-in, at ${page.url()}`);
    const f = page.locator('[data-demo-switch]');
    await f
      .locator('select')
      .selectOption(await f.locator('option', { hasText: 'Owner Local' }).getAttribute('value'));
    await Promise.all([
      page.waitForURL((u) => !u.pathname.endsWith('/sign-in')),
      f.locator('button').click(),
    ]);
    await page.waitForLoadState('networkidle');
    assert(/\/experience\/open\/parts$|\/parts$/.test(page.url()), `after sign-in at ${page.url()}`);
    for (const [target, want] of Object.entries(targets)) {
      await page.goto(`${BASE}/en/experience/open/${target}`, { waitUntil: 'networkidle' });
      // Someone with several companies chooses one, then lands on the same screen.
      if (page.url().includes('/experience/open/')) {
        await page.screenshot({ path: `${SHOTS}/desktop-en-9-choose-company.png` });
        await Promise.all([
          page.waitForURL(/\/c\//),
          page.locator('main a', { hasText: 'Gulf Auto Care' }).click(),
        ]);
      }
      await page.waitForLoadState('networkidle');
      assert(want.test(new URL(page.url()).pathname), `${target} → ${page.url()}`);
      assert((await page.locator('main h1').count()) > 0, `${target}: no page heading`);
    }
    const missing = await page.goto(`${BASE}/en/experience/open/nowhere`);
    assert(missing.status() === 404, 'unknown target');
    await context.close();
  });

  await check('no script errors on the page', async () =>
    assert(!errors.length, errors.slice(0, 3).join(' | ')),
  );
  await browser.close();
  const passed = results.filter(Boolean).length;
  console.log(`${passed}/${results.length} film checks passed`);
  process.exit(passed === results.length ? 0 : 1);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
