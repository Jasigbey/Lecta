// Builds the 54-beat (27 s @ 120 BPM) music edit from the measured beat grid.
// Usage: node music-edit.mjs <analysis.json> <song> <out.wav>
// Film beat b sits at exactly 0.5*b s. Each segment maps a run of film beats onto song beats k,
// placed so song beat k lands exactly on its film beat (drift inside a segment < 2 ms).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const FF = process.env.FFMPEG || 'C:/Python314/Lib/site-packages/imageio_ffmpeg/binaries/ffmpeg-win-x86_64-v9.0.2.exe';
const [, , analysisPath, songPath, outPath] = process.argv;
const A = JSON.parse(fs.readFileSync(analysisPath, 'utf8')).songs[0];
const SR = 48000, BEAT = 0.5, BEATS = 54, DUR = BEATS * BEAT;
const songBeat = (k) => A.firstBeat + k * A.period;

// film beats [from, to) <- song beat kStart (k for film beat `from`)
export const SEGMENTS = [
  { from: 0, to: 16, k: 19, note: 'intro bars 4-6 + drop bar 7 (drop on film beat 12)' },
  { from: 16, to: 50, k: 63, note: 'drop phrase 2 (bars 15-22) + final hit + breakdown start' },
  { from: 50, to: 54, k: 124, note: 'last breakdown bar: build, gap, return on beat 53' },
];
// crossfade window around each cut: [beat - pre, beat + post] seconds
const XF = { 16: [0.010, 0.002], 50: [0.030, 0.010] };

const r = spawnSync(FF, ['-v', 'error', '-i', songPath, '-ac', '2', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
if (r.status !== 0) throw new Error(String(r.stderr));
const src = new Float32Array(r.stdout.buffer.slice(r.stdout.byteOffset, r.stdout.byteOffset + r.stdout.byteLength));
const srcFrames = src.length / 2;
const N = Math.round(DUR * SR);
const out = new Float32Array(N * 2);

// sample from source with linear interpolation (offsets are fractional)
const at = (t, ch) => { const p = t * SR, i = Math.floor(p), f = p - i; if (i < 0 || i + 1 >= srcFrames) return 0; return src[2 * i + ch] * (1 - f) + src[2 * (i + 1) + ch] * f; };

for (let n = 0; n < N; n++) {
  const t = n / SR;
  let L = 0, R = 0;
  for (let s = 0; s < SEGMENTS.length; s++) {
    const seg = SEGMENTS[s];
    const t0 = seg.from * BEAT, t1 = seg.to * BEAT;
    const inPre = s > 0 ? XF[seg.from] : [0, 0];
    const outPost = s < SEGMENTS.length - 1 ? XF[seg.to] : [0, 0];
    const a = t0 - inPre[0], b = t1 + outPost[1];
    if (t < a || t >= b) continue;
    let g = 1;
    if (s > 0 && t < t0 + inPre[1]) { const x = (t - a) / (inPre[0] + inPre[1]); g *= Math.sin(0.5 * Math.PI * x); }
    if (s < SEGMENTS.length - 1 && t > t1 - outPost[0]) { const x = (b - t) / (outPost[0] + outPost[1]); g *= Math.sin(0.5 * Math.PI * x); }
    const ts = songBeat(seg.k) + (t - t0); // song time
    L += g * at(ts, 0); R += g * at(ts, 1);
  }
  out[2 * n] = L; out[2 * n + 1] = R;
}
// 5 ms fade in, 15 ms fade out
const fi = Math.round(0.005 * SR), fo = Math.round(0.015 * SR);
for (let n = 0; n < fi; n++) { out[2 * n] *= n / fi; out[2 * n + 1] *= n / fi; }
for (let n = 0; n < fo; n++) { const g = n / fo, m = N - 1 - n; out[2 * m] *= g; out[2 * m + 1] *= g; }

// write 24-bit PCM WAV
const bytes = 3, data = Buffer.alloc(N * 2 * bytes);
for (let i = 0; i < N * 2; i++) { let v = Math.max(-1, Math.min(1, out[i])); v = Math.round(v * 8388607); data.writeIntLE(v, i * bytes, 3); }
const h = Buffer.alloc(44);
h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(SR, 24);
h.writeUInt32LE(SR * 2 * bytes, 28); h.writeUInt16LE(2 * bytes, 32); h.writeUInt16LE(8 * bytes, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
fs.writeFileSync(outPath, Buffer.concat([h, data]));

// report: song times per segment + level around each cut (discontinuity check)
for (const s of SEGMENTS) console.log(`film ${(s.from * BEAT).toFixed(2)}-${(s.to * BEAT).toFixed(2)}s  <- song ${songBeat(s.k).toFixed(3)}-${songBeat(s.k + s.to - s.from).toFixed(3)}s  (${s.note})`);
const rms = (t, w) => { let q = 0, c = 0; for (let n = Math.round((t) * SR); n < Math.round((t + w) * SR); n++) { q += out[2 * n] ** 2 + out[2 * n + 1] ** 2; c += 2; } return (10 * Math.log10(q / c + 1e-12)).toFixed(1); };
for (const cut of [16, 50]) { const t = cut * BEAT; console.log(`cut @${t}s: rms before ${rms(t - 0.06, 0.05)} dB | across ${rms(t - 0.015, 0.03)} dB | after ${rms(t + 0.01, 0.05)} dB`); }
let peak = 0; for (const v of out) peak = Math.max(peak, Math.abs(v));
console.log(`wrote ${outPath}: ${DUR}s, ${SR} Hz, peak ${(20 * Math.log10(peak)).toFixed(2)} dBFS`);
