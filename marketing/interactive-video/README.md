# Auto360 interactive product film

"Every part. Every job. One clear view." An interactive film inside the web ERP, and a 30-second
vertical video made from the same scenes. Built and checked on this PC only: **not deployed or
published anywhere**.

| What | Where |
| --- | --- |
| Interactive film | http://localhost:3001/en/experience and `/ar/experience` (app running) |
| Film source | `apps/web-erp/src/campaign/` (scenes `film.ts`, words `copy.ts`, state `machine.ts`, drawing `Stage.tsx`, player `InteractiveFilm.tsx`, links `targets.ts`) |
| Pages | `apps/web-erp/src/app/[locale]/experience/` |
| Captured screens | `apps/web-erp/public/campaign/shots/`, positions in `src/campaign/shots.json` |
| Videos | `outputs/videos/auto360-main-30s-vertical-{en,ar}.mp4` (1080×1920, 30 fps, H.264, silent AAC) |
| Captions, posters | `outputs/subtitles/*.vtt`, `*.srt`; `outputs/thumbnails/auto360-poster-{en,ar}.jpg` |
| Screenshots | `outputs/screenshots/` (made by the checks; not kept in git) |
| Documents | `PRODUCT_AUDIT.md`, `BRAND_AUDIT.md`, `STORYBOARD.md`, `ASSET_LICENSES.md` |

## Commands

Run from the repository root. Capture, checks and rendering need the app running with demo mode on
and the demo company present; rendering also needs `ffmpeg` and `ffprobe`.

```bash
pnpm build && pnpm start:local --skip-build             # run (leave it running)
node marketing/interactive-video/scripts/capture.cjs    # re-take the screens
pnpm build                                              # needed after a re-take; then restart
node marketing/interactive-video/scripts/verify.cjs     # browser checks of the film
node marketing/interactive-video/scripts/render.cjs     # both videos (or: render.cjs en)
pnpm --filter @erp/web-erp test                         # includes the film's unit tests
```

## How it works

The film is drawn by the browser from data: a scene and a time give one frame. The player adds live
controls, the question, the pins and the end buttons as ordinary HTML. The renderer opens
`/experience?render=full`, asks for each frame at an exact time and pipes it into ffmpeg. There is
no video file in the interactive film, so there is no video playback to fail; a picture that fails
to load pauses the film and offers retry and a product link. Remotion is not used.

Product links go to `/{locale}/experience/open/{target}`, which signs the viewer in if needed and
opens the real screen of their company (or lets them choose among several). Demo sign-in now
returns to such a link.

## Not included

- The 15-second, 6-second, landscape and 4:5 videos (the scope chosen was the film and one video).
- Sound: no narration, music or effects, because none that is licensed was provided. There is
  therefore no mute button. Captions carry the narration.
- Live footage of a workshop.
- A "Request a demo" button and a web address on the end card: the product has no demo-request
  route and no approved public domain.
- Analytics: the web app has none, and no tracking was added.

## Before publishing

- Approve showing these screens publicly. `/experience` needs no sign-in, and so do the pictures
  under `/campaign/`. They show only the synthetic demo company, but any deployment of this build
  would serve them.
- The film's product links need an account in that installation. A public viewer without one stops
  at sign-in; decide where outside visitors should go (public demo installation, contact page).
- Have the Arabic copy reviewed by a native marketing writer.
- Confirm the right to use the name "Auto360".
- Re-take the screens close to release: they show dates around December 2026.

## Moving to a separate site

Copy `src/campaign/` and `public/campaign/` into a Next.js app, add the page, and change
`targets.ts` to full addresses of the product.
