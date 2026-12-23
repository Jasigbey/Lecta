// Renders film.html with headless Chrome.
//   node tools/render.mjs stills name=t,name=t,... [outDir]    -> PNG stills
//   node tools/render.mjs film out.mp4 [fromSec] [toSec]       -> 60 fps video, 4 subframes per frame (tmix), 180-degree shutter
// The page must expose window.filmReady and async window.seek(t). Every frame is a pure function of t.
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const FF = process.env.FFMPEG || 'C:/Python314/Lib/site-packages/imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v9.0.2.exe';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.ttf': 'font/ttf', '.mp4': 'video/mp4', '.wav': 'audio/wav', '.svg': 'image/svg+xml' };

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      const p = path.normalize(path.join(ROOT, rel));
      if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(p).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(p).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv));
  });
}

const [, , mode, ...args] = process.argv;
const srv = await serve();
const browser = await chromium.launch({ executablePath: CHROME, args: ['--force-color-profile=srgb', '--autoplay-policy=no-user-gesture-required', '--disable-lcd-text'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 1440 }, deviceScaleFactor: 1 });
page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) || m.text().startsWith('[film]')) console.log(`[page ${m.type()}]`, m.text()); });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
page.on('response', (r) => { if (r.status() >= 400 && !r.url().endsWith('/favicon.ico')) console.log(`[http ${r.status()}]`, r.url()); });
await page.goto(`http://127.0.0.1:${srv.address().port}/film.html`);
await page.waitForFunction(() => window.filmReady === true, null, { timeout: 180000 });

if (mode === 'stills') {
  const [spec, outDir = 'build/stills'] = args;
  fs.mkdirSync(path.resolve(ROOT, outDir), { recursive: true });
  for (const item of spec.split(',')) {
    const [name, ts] = item.includes('=') ? item.split('=') : [item, item];
    const t0 = performance.now();
    await page.evaluate((t) => window.seek(t), parseFloat(ts));
    await page.screenshot({ path: path.resolve(ROOT, outDir, `${name}.png`) });
    console.log(`still ${name} @${ts}s (${(performance.now() - t0).toFixed(0)} ms)`);
  }
} else if (mode === 'eval') { // debug: node tools/render.mjs eval <t> "<expression>"
  const [ts, expr] = args;
  await page.evaluate((t) => window.seek(t), parseFloat(ts));
  console.log(JSON.stringify(await page.evaluate((e) => eval(e), expr), null, 1));
} else if (mode === 'film') {
  const [out, fromS = '0', toS = '27'] = args;
  const FPS = 60, SUB = 4, SHUTTER = 0.5, from = parseFloat(fromS), to = parseFloat(toS); // shutter: fraction of the frame interval the subframes span
  const frames = Math.round((to - from) * FPS);
  // subframes s=0..3 sit at the centres of four equal slices of the open-shutter interval, centred on the frame time
  const ff = spawn(FF, ['-y', '-hide_banner', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS * SUB), '-c:v', 'png', '-i', '-',
    '-vf', `tmix=frames=${SUB}:weights=1 1 1 1,select='not(mod(n+1\\,${SUB}))',setpts=N/${FPS}/TB`, '-r', String(FPS),
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '14', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.resolve(ROOT, out)], { stdio: ['pipe', 'inherit', 'inherit'] });
  const tStart = performance.now();
  for (let f = 0; f < frames; f++) {
    for (let s = 0; s < SUB; s++) {
      const t = from + (f + ((s + 0.5) / SUB - 0.5) * SHUTTER) / FPS;
      await page.evaluate((t) => window.seek(t), Math.max(0, t));
      const buf = await page.screenshot({ type: 'png' });
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
    }
    if (f % 60 === 0) console.log(`frame ${f}/${frames}  ${((performance.now() - tStart) / 1000).toFixed(0)} s`);
  }
  ff.stdin.end();
  await new Promise((r) => ff.on('close', r));
}
await browser.close();
srv.close();
