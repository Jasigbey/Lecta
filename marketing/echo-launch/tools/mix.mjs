// Mixes the downloaded Mixkit SFX over the music edit, each placed so its measured loud peak lands on its event,
// then loudness-normalises the mix to -14 LUFS (two-pass loudnorm).
//   node tools/mix.mjs            -> build/mix.wav
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FF = process.env.FFMPEG || 'C:/Python314/Lib/site-packages/imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v9.0.2.exe';
const an = JSON.parse(fs.readFileSync(path.join(ROOT, 'build/audio-analysis.json'), 'utf8'));
const SFX = Object.fromEntries(an.sfx.map((s) => [s.file.split('-')[0], s]));

// [time the sound's loud peak should land (s), Mixkit id, trim (dB)]
const EV = [
  [0.5, '2608', -2], [0.5, '2358', -2],                        // b0-1 squeeze into the period, dot -> pill
  [1.0, '3120', -3],                                           // b2 tagline rises
  [1.48, '1113', -4],                                          // b3 click
  [2.2, '1439', -2], [2.5, '1433', -1],                        // b4-5 iris closes, snaps open
  [3.0, '3115', -3], [3.5, '2620', -2],                        // b6-7 square, tile
  [4.0, '1105', -3], [4.5, '2380', -2],                        // b8-9 the grid unfolds
  [5.0, '1527', -3],                                           // b10 bento, glass labels
  [5.49, '1113', -4], [6.0, '2627', -1],                       // b11 click P2, the zoom lands on the drop
  [6.25, '2357', -5], [6.5, '2357', -4], [6.75, '2357', -5], [7.0, '2357', -4], [7.25, '2357', -3], // b12-14 "today"
  [7.62, '3000', -3],                                          // b15 melt
  [8.0, '1531', -3],                                           // b16 the droplet lands and spreads
  [8.49, '1113', -4], [8.53, '1120', -4],                      // b17 click adjust
  [9.0, '2936', -3], [9.5, '1527', -3], [10.0, '2866', -5],    // b18-20 lens, relight, golden hour
  [10.55, '1489', -4], [11.05, '3005', -3], [11.45, '2621', -1], // b21-23 orb, P3, flood
  [12.05, '2866', -5], [12.55, '2577', -6], [13.0, '2354', -4], [13.6, '3124', -5], // b24-27 lock screen
  [14.0, '2620', -2], [14.55, '2358', -3], [15.05, '3000', -3], [15.55, '913', -2], [16.05, '3120', -3], // b28-32
  [16.5, '2585', -4], [17.0, '2386', -2], [17.55, '3115', -3], [18.05, '1530', -3], [18.55, '1468', -5], // b33-37
  [19.05, '1106', -4], [19.49, '1113', -4], [19.55, '2870', -3], // b38-39 answers, correct
  [19.99, '1113', -5], [20.02, '3124', -4],                     // b40 click 20
  [20.6, '1489', -4], [20.99, '1113', -4], [21.05, '2867', -3], // b41-42 Start round -> Ready
  [21.55, '2577', -5], [22.1, '2866', -5], [22.75, '1348', -4], [23.05, '600', -4], // b43-46 Order
  [24.0, '1143', -2], [24.8, '2608', -3],                       // b47-49 flood, impact on the final hit, contract
  [25.02, '1433', -1], [25.68, '1439', -2],                     // b50-51 iris
  [25.95, '1492', -3], [26.35, '2608', -4], [26.55, '3005', -2], // b52-53 flood, pill, dot, letters
];

const inputs = ['-i', path.join(ROOT, 'build/music-edit.wav')];
const chains = ['[0:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[m]'];
EV.forEach(([t, id, trim], i) => {
  const s = SFX[id]; if (!s) throw new Error(`no SFX ${id}`);
  const start = t - s.loudPeakT; if (start < 0) throw new Error(`${id} at ${t}s would start before 0`);
  const gain = Math.max(-20, Math.min(18, -18 - s.rmsPeakDb)) + trim; // level-match by short-term RMS peak, then trim
  inputs.push('-i', path.join(ROOT, 'assets/sfx', s.file));
  chains.push(`[${i + 1}:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,volume=${gain.toFixed(2)}dB,adelay=${Math.round(start * 1000)}:all=1[s${i}]`);
});
const mixGraph = `${chains.join(';')};[m]${EV.map((_, i) => `[s${i}]`).join('')}amix=inputs=${EV.length + 1}:normalize=0:duration=first[mix]`;

const run = (args) => { const r = spawnSync(FF, ['-hide_banner', '-nostats', ...args], { encoding: 'utf8', maxBuffer: 1 << 26 }); if (r.status !== 0) { console.error(r.stderr.slice(-3000)); process.exit(1); } return r.stderr; };
// pass 1: measure
const err = run([...inputs, '-filter_complex', `${mixGraph};[mix]loudnorm=I=-14:TP=-1:LRA=11:print_format=json`, '-f', 'null', '-']);
const m = JSON.parse(err.slice(err.lastIndexOf('{'), err.lastIndexOf('}') + 1));
console.log('measured', m.input_i, 'LUFS, TP', m.input_tp);
// pass 2: apply (linear)
const out = path.join(ROOT, 'build/mix.wav');
run([...inputs, '-filter_complex', `${mixGraph};[mix]loudnorm=I=-14:TP=-1:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,aresample=48000[o]`, '-map', '[o]', '-c:a', 'pcm_s24le', '-y', out]);
const chk = run(['-i', out, '-af', 'loudnorm=I=-14:TP=-1:LRA=11:print_format=json', '-f', 'null', '-']);
const c = JSON.parse(chk.slice(chk.lastIndexOf('{'), chk.lastIndexOf('}') + 1));
console.log(`wrote ${path.relative(ROOT, out)}: ${c.input_i} LUFS, true peak ${c.input_tp} dBTP, ${EV.length} sound effects`);
