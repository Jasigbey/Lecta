// Checks a rendered film: one frame per beat on a contact sheet, and a scan for single-frame pops
// (frame-difference spikes at least 3x their neighbours).
//   node tools/qa.mjs [video=build/echo-launch.mp4]   -> build/qa/beats.jpg, build/qa/diff.json
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FF = process.env.FFMPEG || 'C:/Python314/Lib/site-packages/imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v9.0.2.exe';
const video = path.resolve(ROOT, process.argv[2] || 'build/echo-launch.mp4');
const qa = path.join(ROOT, 'build/qa'); fs.mkdirSync(qa, { recursive: true });
const run = (args) => { const r = spawnSync(FF, ['-hide_banner', '-nostats', ...args], { encoding: 'utf8', maxBuffer: 1 << 28, cwd: qa }); if (r.status !== 0) { console.error(r.stderr.slice(-2000)); process.exit(1); } return r.stderr; };

// 1) one frame per beat (a quarter beat in), 9 x 6 contact sheet
const frames = Array.from({ length: 54 }, (_, b) => Math.round((b * 0.5 + 0.25) * 60));
fs.copyFileSync(path.join(ROOT, 'assets/fonts/Geist[wght].ttf'), path.join(qa, 'geist.ttf')); // ffmpeg runs in build/qa, so the font path needs no escaping
run(['-i', video, '-vf', `select='${frames.map((n) => `eq(n\\,${n})`).join('+')}',scale=240:240,drawtext=fontfile=geist.ttf:text='b%{eif\\:n\\:d}':x=6:y=6:fontsize=18:fontcolor=white:box=1:boxcolor=black@0.55,tile=9x6:padding=3:color=gray`, '-frames:v', '1', '-y', path.join(qa, 'beats.jpg')]);

// 2) frame differences: mean absolute difference of consecutive frames, grey at 480 px, computed here from raw
// pixels (ffmpeg's tblend + signalstats reported phantom differences between identical frames)
const S = 480, raw = spawnSync(FF, ['-hide_banner', '-loglevel', 'error', '-i', video, '-vf', `scale=${S}:${S},format=gray`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 30 }).stdout;
const n = Math.floor(raw.length / (S * S)), d = [];
for (let f = 1; f < n; f++) { let sum = 0; const a = (f - 1) * S * S, b = f * S * S; for (let i = 0; i < S * S; i++) sum += Math.abs(raw[b + i] - raw[a + i]); d.push(sum / (S * S)); } // d[i] = |frame i+1 - frame i|
const FLOOR = 0.6, pops = [];
for (let i = 1; i < d.length - 1; i++) { // a jump: one difference much larger than both neighbours
  if (d[i] > FLOOR && d[i] > 3 * Math.max(d[i - 1], d[i + 1])) pops.push({ kind: 'jump', frame: i + 1, t: +((i + 1) / 60).toFixed(3), diff: d[i], neighbours: [d[i - 1], d[i + 1]] });
}
for (let i = 1; i < d.length - 2; i++) { // a single odd frame: two adjacent large differences between small ones
  const lo = Math.min(d[i], d[i + 1]), hi = Math.max(d[i - 1], d[i + 2]);
  if (lo > FLOOR && lo > 3 * hi) pops.push({ kind: 'odd frame', frame: i + 1, t: +((i + 1) / 60).toFixed(3), diff: [d[i], d[i + 1]], neighbours: [d[i - 1], d[i + 2]] });
}
fs.writeFileSync(path.join(qa, 'diff.json'), JSON.stringify({ frames: d.length + 1, diff: d.map((v) => +v.toFixed(3)), pops }, null, 1));
console.log(`${d.length + 1} frames; beat sheet -> build/qa/beats.jpg; ${pops.length} pop(s)`);
for (const p of pops) console.log(`  ${p.kind} at frame ${p.frame} (${p.t}s): ${JSON.stringify(p.diff)} vs ${JSON.stringify(p.neighbours)}`);
