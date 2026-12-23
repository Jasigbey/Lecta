import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import path from 'node:path';
const [,, ffmpeg, out, onlyFrames] = process.argv;
const FPS = 30, DUR = 38.5;
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
await page.goto('file:///' + path.resolve('promo.html').split(path.sep).join('/'));
await page.waitForLoadState('networkidle');
if (onlyFrames) {
  for (const t of onlyFrames.split(',').map(Number)) {
    await page.evaluate(t => render(t), t);
    await page.screenshot({ path: `frame_${t}.jpg`, type: 'jpeg', quality: 80 });
  }
} else {
  const ff = spawn(ffmpeg, ['-y','-f','image2pipe','-framerate',String(FPS),'-c:v','mjpeg','-i','-',
    '-c:v','libx264','-pix_fmt','yuv420p','-preset','slow','-crf','18','-movflags','+faststart', out], { stdio: ['pipe','inherit','inherit'] });
  for (let f = 0; f < FPS * DUR; f++) {
    await page.evaluate(t => render(t), f / FPS);
    const buf = await page.screenshot({ type: 'jpeg', quality: 95 });
    if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
    if (f % 150 === 0) console.log('frame', f);
  }
  ff.stdin.end();
  await new Promise(r => ff.on('close', r));
}
await browser.close();
