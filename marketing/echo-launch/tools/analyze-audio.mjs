// Measures the song's beat grid + section energies and every SFX's peak.
// Usage: node analyze-audio.mjs <assetsDir> <outJson>
// Decoding goes through ffmpeg (path in FFMPEG env var or the imageio-ffmpeg default).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const FF = process.env.FFMPEG || 'C:/Python314/Lib/site-packages/imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v9.0.2.exe';
const [, , assetsDir, outJson] = process.argv;
if (!assetsDir || !outJson) { console.error('usage: node analyze-audio.mjs <assetsDir> <outJson>'); process.exit(1); }

function decode(file, sr) {
  const r = spawnSync(FF, ['-v', 'error', '-i', file, '-map', '0:a:0', '-ac', '1', '-ar', String(sr), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`ffmpeg failed on ${file}: ${r.stderr}`);
  const b = r.stdout;
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
}

// RBJ biquad
function biquad(x, sr, type, f0, Q = Math.SQRT1_2) {
  const w = 2 * Math.PI * f0 / sr, c = Math.cos(w), s = Math.sin(w), a = s / (2 * Q);
  let b0, b1, b2, a0, a1, a2;
  if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; }
  else { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; }
  a0 = 1 + a; a1 = -2 * c; a2 = 1 - a;
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}

const db = (p) => 10 * Math.log10(1e-12 + p);

function frameEnergy(x, hop) {
  const F = Math.floor(x.length / hop), e = new Float64Array(F);
  for (let f = 0; f < F; f++) { let s = 0; for (let i = f * hop; i < (f + 1) * hop; i++) s += x[i] * x[i]; e[f] = s / hop; }
  return e;
}

// ---------------- song ----------------
function analyzeSong(file) {
  const SR = 22050, HOP = 64, FPS = SR / HOP;
  const x = decode(file, SR);
  const low = biquad(biquad(x, SR, 'lp', 120), SR, 'lp', 120);
  const high = biquad(biquad(x, SR, 'hp', 6000), SR, 'hp', 6000);
  const eAll = frameEnergy(x, HOP), eLow = frameEnergy(low, HOP), eHigh = frameEnergy(high, HOP);
  const F = eAll.length;
  // onset strength: rectified log-energy flux, low band weighted
  const on = new Float64Array(F);
  for (let f = 1; f < F; f++) {
    on[f] = Math.max(0, Math.log(1e-10 + eLow[f]) - Math.log(1e-10 + eLow[f - 1]))
      + 0.4 * Math.max(0, Math.log(1e-10 + eAll[f]) - Math.log(1e-10 + eAll[f - 1]));
  }
  // remove 1 s running mean
  const W = Math.round(FPS); const det = new Float64Array(F); let acc = 0;
  for (let f = 0; f < F; f++) { acc += on[f]; if (f >= W) acc -= on[f - W]; det[f] = Math.max(0, on[f] - acc / Math.min(f + 1, W)); }
  const mag = (bpm) => { const w = 2 * Math.PI * (bpm / 60) / FPS; let re = 0, im = 0; for (let f = 0; f < F; f++) { re += det[f] * Math.cos(w * f); im -= det[f] * Math.sin(w * f); } return { m: Math.hypot(re, im), ph: Math.atan2(im, re) }; };
  let best = { m: -1 };
  for (let bpm = 110; bpm <= 130; bpm += 0.01) { const r = mag(bpm); if (r.m > best.m) best = { ...r, bpm }; }
  for (let bpm = best.bpm - 0.012; bpm <= best.bpm + 0.012; bpm += 0.0005) { const r = mag(bpm); if (r.m > best.m) best = { ...r, bpm }; }
  const period = 60 / best.bpm;
  let t0 = (-best.ph / (2 * Math.PI)) * period; while (t0 < 0) t0 += period; while (t0 >= period) t0 -= period;
  const dur = x.length / SR;
  const nb = Math.floor((dur - t0) / period);
  // per-beat measured kick onset (max onset within +-35 ms of the grid)
  const beats = [];
  for (let k = 0; k < nb; k++) {
    const tg = t0 + k * period, fc = Math.round(tg * FPS), r = Math.round(0.035 * FPS);
    let bm = -1, bf = fc; for (let f = Math.max(1, fc - r); f <= Math.min(F - 1, fc + r); f++) if (det[f] > bm) { bm = det[f]; bf = f; }
    const a = Math.floor(tg * FPS), b = Math.floor((tg + period) * FPS);
    let sa = 0, sl = 0, sh = 0; for (let f = a; f < b && f < F; f++) { sa += eAll[f]; sl += eLow[f]; sh += eHigh[f]; }
    const n = Math.max(1, Math.min(b, F) - a);
    beats.push({ k, grid: +tg.toFixed(4), onset: +(bf / FPS).toFixed(4), strength: +bm.toFixed(3), all: +db(sa / n).toFixed(1), low: +db(sl / n).toFixed(1), high: +db(sh / n).toFixed(1) });
  }
  // bar phase: section changes happen at bar lines
  let barPhase = 0, bestS = -1;
  for (let p = 0; p < 4; p++) { let S = 0; for (let k = p + 4; k < nb; k += 4) S += Math.abs(beats[k].low - beats[k - 1].low) + Math.abs(beats[k].all - beats[k - 1].all); if (S > bestS) { bestS = S; barPhase = p; } }
  const bars = [];
  for (let k = barPhase, i = 0; k + 4 <= nb; k += 4, i++) {
    const bb = beats.slice(k, k + 4); const avg = (key) => +(bb.reduce((s, b) => s + b[key], 0) / 4).toFixed(1);
    bars.push({ bar: i, beat: k, t: bb[0].grid, all: avg('all'), low: avg('low'), high: avg('high') });
  }
  // grid fit quality: median |onset - grid| over strong beats
  const devs = beats.filter((b) => b.strength > 0.5).map((b) => Math.abs(b.onset - b.grid) * 1000).sort((a, b) => a - b);
  return { file: path.basename(file), duration: +dur.toFixed(3), bpm: +best.bpm.toFixed(4), period: +period.toFixed(6), firstBeat: +t0.toFixed(4), barPhase, gridMedianDevMs: devs.length ? +devs[Math.floor(devs.length / 2)].toFixed(1) : null, bars, beats };
}

// ---------------- sfx ----------------
function analyzeSfx(file) {
  const SR = 44100, x = decode(file, SR), WIN = Math.round(0.005 * SR);
  let pk = 0, pki = 0; for (let i = 0; i < x.length; i++) { const v = Math.abs(x[i]); if (v > pk) { pk = v; pki = i; } }
  const e = frameEnergy(x, WIN); let em = 0, emi = 0; for (let f = 0; f < e.length; f++) if (e[f] > em) { em = e[f]; emi = f; }
  // smoothed (30 ms) loudness peak = the perceived hit
  const S = 6; let sm = 0, smi = 0; for (let f = 0; f + S <= e.length; f++) { let s = 0; for (let j = 0; j < S; j++) s += e[f + j]; if (s > sm) { sm = s; smi = f; } }
  let onset = 0; for (let f = 0; f < e.length; f++) if (db(e[f]) > db(em) - 20) { onset = f * WIN / SR; break; }
  let end = e.length - 1; for (let f = e.length - 1; f >= 0; f--) if (db(e[f]) > db(em) - 40) { end = f; break; }
  return { file: path.basename(file), duration: +(x.length / SR).toFixed(3), samplePeakT: +(pki / SR).toFixed(4), samplePeakDb: +(20 * Math.log10(pk + 1e-12)).toFixed(1),
    loudPeakT: +((smi + S / 2) * WIN / SR).toFixed(4), onsetT: +onset.toFixed(4), tailEndT: +((end + 1) * WIN / SR).toFixed(3), rmsPeakDb: +db(em).toFixed(1) };
}

const songDir = path.join(assetsDir, 'music');
const sfxDir = path.join(assetsDir, 'sfx');
const songs = fs.readdirSync(songDir).filter((f) => /\.(mp3|wav)$/i.test(f)).map((f) => analyzeSong(path.join(songDir, f)));
const sfx = fs.readdirSync(sfxDir).filter((f) => /\.(mp3|wav)$/i.test(f)).sort((a, b) => parseInt(a) - parseInt(b)).map((f) => analyzeSfx(path.join(sfxDir, f)));
fs.mkdirSync(path.dirname(outJson), { recursive: true });
fs.writeFileSync(outJson, JSON.stringify({ songs, sfx }, null, 1));

for (const s of songs) {
  console.log(`${s.file}: ${s.bpm} BPM (period ${s.period}s), first beat ${s.firstBeat}s, bar phase ${s.barPhase}, grid dev ${s.gridMedianDevMs} ms, ${s.duration}s`);
  console.log('bar  time    all   low  high');
  for (const b of s.bars) console.log(`${String(b.bar).padStart(3)} ${b.t.toFixed(2).padStart(7)} ${b.all.toFixed(1).padStart(6)} ${b.low.toFixed(1).padStart(5)} ${b.high.toFixed(1).padStart(5)}`);
}
console.log('\nSFX                                       dur   onset  loudPk sampPk  tail  peakdB');
for (const f of sfx) console.log(`${f.file.padEnd(40)} ${f.duration.toFixed(2).padStart(5)} ${f.onsetT.toFixed(3).padStart(6)} ${f.loudPeakT.toFixed(3).padStart(6)} ${f.samplePeakT.toFixed(3).padStart(6)} ${f.tailEndT.toFixed(2).padStart(5)} ${f.samplePeakDb.toFixed(1).padStart(6)}`);
