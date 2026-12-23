// Renders the whole film in 3-second chunks on parallel headless Chrome workers, then joins the chunks
// (stream copy) and lays the mix under them.
//   node tools/render-film.mjs [workers=4]      -> build/echo-launch.mp4
// Chunks already in build/chunks are kept, so deleting one chunk and re-running re-renders just that part.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FF = process.env.FFMPEG || 'C:/Python314/Lib/site-packages/imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v9.0.2.exe';
const WORKERS = parseInt(process.argv[2] || '4', 10), DUR = 27, CH = 9, PER = DUR / CH; // 180 frames per chunk
const dir = path.join(ROOT, 'build/chunks'); fs.mkdirSync(dir, { recursive: true });
const jobs = Array.from({ length: CH }, (_, i) => ({ i, from: i * PER, to: (i + 1) * PER, out: path.join(dir, `c${String(i).padStart(2, '0')}.mp4`) }));
const todo = jobs.filter((j) => !fs.existsSync(j.out));
const t0 = Date.now();
console.log(`${todo.length} of ${CH} chunks to render on ${WORKERS} workers`);
async function worker() {
  for (let j; (j = todo.shift());) {
    const tmp = `${j.out}.part.mp4`;
    await new Promise((resolve, reject) => {
      const p = spawn(process.execPath, [path.join(ROOT, 'tools/render.mjs'), 'film', tmp, String(j.from), String(j.to)], { cwd: ROOT });
      const log = (d) => { for (const l of String(d).split('\n')) if (l.trim() && !/favicon|404/.test(l)) console.log(`[c${j.i}] ${l}`); };
      p.stdout.on('data', log); p.stderr.on('data', log);
      p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`chunk ${j.i} exited ${code}`))));
    });
    fs.renameSync(tmp, j.out);
    console.log(`[c${j.i}] done (${((Date.now() - t0) / 60000).toFixed(1)} min)`);
  }
}
await Promise.all(Array.from({ length: WORKERS }, worker));
const list = path.join(dir, 'list.txt');
fs.writeFileSync(list, jobs.map((j) => `file '${j.out.replace(/\\/g, '/')}'`).join('\n'));
const out = path.join(ROOT, 'build/echo-launch.mp4');
const r = spawnSync(FF, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-i', path.join(ROOT, 'build/mix.wav'),
  '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-shortest', '-movflags', '+faststart', out], { encoding: 'utf8' });
if (r.status !== 0) { console.error(r.stderr); process.exit(1); }
console.log(`wrote ${path.relative(ROOT, out)} in ${((Date.now() - t0) / 60000).toFixed(1)} min`);
