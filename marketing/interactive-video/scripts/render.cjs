/**
 * Renders the 30-second vertical video from the same scenes the interactive film plays: each frame
 * is drawn by the app at an exact time, photographed, and piped straight into ffmpeg (no frame
 * files on disk). Writes the MP4, a poster and caption files to outputs/. Needs the app running and
 * ffmpeg/ffprobe on the PATH. The videos are silent (a silent audio track is included so that
 * social platforms accept them).
 *   node marketing/interactive-video/scripts/render.cjs [en] [ar]
 */
const { spawn, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const { chromium } = require(require.resolve('playwright', { paths: [root] }));

const BASE = process.env.CAMPAIGN_APP_URL ?? 'http://localhost:3001';
const OUT = path.resolve(__dirname, '../outputs');
const FPS = 30;
const dirs = Object.fromEntries(['videos', 'subtitles', 'thumbnails'].map((d) => [d, path.join(OUT, d)]));
for (const d of Object.values(dirs)) fs.mkdirSync(d, { recursive: true });

async function render(browser, locale) {
  const context = await browser.newContext({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await page.goto(`${BASE}/${locale}/experience?render=full`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__film);
  const duration = await page.evaluate(() => window.__film.duration);
  const frames = Math.round((duration / 1000) * FPS);
  const name = `auto360-main-30s-vertical-${locale}`;
  const file = path.join(dirs.videos, `${name}.mp4`);
  const ffmpeg = spawn(
    'ffmpeg',
    [
      '-y',
      '-loglevel',
      'error',
      '-f',
      'image2pipe',
      '-framerate',
      String(FPS),
      '-i',
      '-',
      '-f',
      'lavfi',
      '-i',
      'anullsrc=channel_layout=stereo:sample_rate=48000',
      '-map',
      '0:v',
      '-map',
      '1:a',
      '-shortest',
      '-vf',
      'scale=1080:1920:flags=lanczos:out_range=tv,format=yuv420p',
      '-c:v',
      'libx264',
      '-preset',
      'slow',
      '-crf',
      '20',
      '-c:a',
      'aac',
      '-b:a',
      '96k',
      '-movflags',
      '+faststart',
      file,
    ],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  );
  const done = new Promise((ok, fail) =>
    ffmpeg.on('close', (code) => (code === 0 ? ok() : fail(new Error(`ffmpeg exited ${code}`)))),
  );
  for (let i = 0; i < frames; i++) {
    await page.evaluate((t) => window.__film.seek(t), Math.round((i * 1000) / FPS));
    const jpeg = await page.screenshot({ type: 'jpeg', quality: 94 });
    if (!ffmpeg.stdin.write(jpeg)) await new Promise((r) => ffmpeg.stdin.once('drain', r));
    if (i % 150 === 0) console.log(`${locale}: frame ${i}/${frames}`);
  }
  ffmpeg.stdin.end();
  await done;

  for (const format of ['vtt', 'srt'])
    fs.writeFileSync(
      path.join(dirs.subtitles, `${name}.${format}`),
      await page.evaluate((f) => window.__film.subtitles(f), format),
    );
  // Poster: the finished end card.
  await page.evaluate((t) => window.__film.seek(t), duration - 100);
  await page.screenshot({
    path: path.join(dirs.thumbnails, `auto360-poster-${locale}.jpg`),
    type: 'jpeg',
    quality: 90,
  });
  await context.close();

  const probe = spawnSync('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'format=duration,size:stream=codec_name,width,height,r_frame_rate,pix_fmt',
    '-of',
    'json',
    file,
  ]);
  const info = JSON.parse(probe.stdout.toString());
  const video = info.streams.find((s) => s.width);
  const audio = info.streams.find((s) => !s.width);
  const summary = {
    file: path.relative(root, file).replaceAll('\\', '/'),
    seconds: Number(info.format.duration),
    megabytes: +(info.format.size / 1048576).toFixed(2),
    video: `${video.codec_name} ${video.width}x${video.height} ${video.r_frame_rate} ${video.pix_fmt}`,
    audio: `${audio.codec_name} (silent)`,
  };
  if (
    video.width !== 1080 ||
    video.height !== 1920 ||
    video.r_frame_rate !== '30/1' ||
    Math.abs(summary.seconds - 30) > 0.2
  )
    throw new Error(`unexpected output: ${JSON.stringify(summary)}`);
  console.log(summary);
  return summary;
}

(async () => {
  const locales = process.argv.slice(2).length ? process.argv.slice(2) : ['en', 'ar'];
  const browser = await chromium.launch();
  const all = [];
  for (const locale of locales) all.push(await render(browser, locale));
  fs.writeFileSync(path.join(OUT, 'videos.json'), JSON.stringify(all, null, 2) + '\n');
  await browser.close();
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
