// Звуковые эффекты: короткие синтезированные звуки без файлов.

export const SFX = [
  'swing',
  'shoot',
  'hit',
  'kill',
  'hurt',
  'dodge',
  'pickup',
  'coin',
  'heal',
  'chest',
  'levelup',
  'quest',
  'telegraph',
  'death',
  'click',
] as const;
export type Sfx = (typeof SFX)[number];

type Wave = OscillatorType;

interface Tone {
  wave: Wave;
  from: number;
  to: number;
  dur: number;
  vol: number;
  at?: number;
}

/** Общий буфер белого шума (детерминированный, без Math.random). */
let noiseBuf: AudioBuffer | null = null;
function noise(ctx: BaseAudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
  const len = Math.floor(ctx.sampleRate * 0.5);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let s = 0x1234567;
  for (let i = 0; i < len; i++) {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    d[i] = ((s >>> 0) / 0xffffffff) * 2 - 1;
  }
  noiseBuf = buf;
  return buf;
}

function tone(ctx: BaseAudioContext, out: AudioNode, t0: number, n: Tone, pitch = 1): void {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  const start = t0 + (n.at ?? 0);
  o.type = n.wave;
  o.frequency.setValueAtTime(n.from * pitch, start);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, n.to * pitch), start + n.dur);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(n.vol, start + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, start + n.dur);
  o.connect(g).connect(out);
  o.start(start);
  o.stop(start + n.dur + 0.02);
}

function burst(
  ctx: BaseAudioContext,
  out: AudioNode,
  t0: number,
  dur: number,
  vol: number,
  type: BiquadFilterType,
  from: number,
  to: number,
): void {
  const src = ctx.createBufferSource();
  src.buffer = noise(ctx);
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(from, t0);
  f.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f).connect(g).connect(out);
  src.start(t0);
  src.stop(t0 + dur + 0.02);
}

const arp = (wave: Wave, notes: number[], step: number, dur: number, vol: number): Tone[] =>
  notes.map((f, i) => ({ wave, from: f, to: f, dur, vol, at: i * step }));

/** Сыграть эффект в момент t0; pitch ≠ 1 — «не та» высота (сбой). */
export function playSfx(ctx: BaseAudioContext, out: AudioNode, name: Sfx, t0: number, pitch = 1): void {
  const tones: Tone[] = [];
  switch (name) {
    case 'swing':
      burst(ctx, out, t0, 0.13, 0.35, 'bandpass', 1800, 500);
      break;
    case 'shoot':
      tones.push({ wave: 'square', from: 620, to: 280, dur: 0.08, vol: 0.12 });
      break;
    case 'hit':
      tones.push({ wave: 'square', from: 190, to: 70, dur: 0.09, vol: 0.2 });
      burst(ctx, out, t0, 0.05, 0.3, 'highpass', 2000, 1200);
      break;
    case 'kill':
      tones.push(...arp('triangle', [520, 390, 260], 0.05, 0.08, 0.18));
      burst(ctx, out, t0, 0.18, 0.2, 'lowpass', 1500, 200);
      break;
    case 'hurt':
      tones.push({ wave: 'sawtooth', from: 320, to: 110, dur: 0.2, vol: 0.18 });
      break;
    case 'dodge':
      burst(ctx, out, t0, 0.18, 0.25, 'highpass', 600, 3000);
      break;
    case 'pickup':
      tones.push({ wave: 'sine', from: 660, to: 1000, dur: 0.09, vol: 0.2 });
      break;
    case 'coin':
      tones.push(...arp('square', [988, 1319], 0.06, 0.09, 0.09));
      break;
    case 'heal':
      tones.push({ wave: 'sine', from: 440, to: 880, dur: 0.3, vol: 0.18 });
      break;
    case 'chest':
      tones.push(...arp('square', [330, 440, 554, 660], 0.06, 0.1, 0.08));
      break;
    case 'levelup':
      tones.push(...arp('triangle', [523, 659, 784, 1047], 0.09, 0.22, 0.22));
      break;
    case 'quest':
      tones.push(...arp('triangle', [392, 494, 587, 784], 0.08, 0.2, 0.2));
      break;
    case 'telegraph':
      tones.push({ wave: 'sawtooth', from: 90, to: 140, dur: 0.45, vol: 0.12 });
      break;
    case 'death':
      tones.push({ wave: 'triangle', from: 420, to: 90, dur: 0.9, vol: 0.25 });
      break;
    case 'click':
      tones.push({ wave: 'sine', from: 900, to: 700, dur: 0.035, vol: 0.12 });
      break;
  }
  for (const n of tones) tone(ctx, out, t0, n, pitch);
}
