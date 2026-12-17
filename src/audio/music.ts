// Музыка: процедурные петли из гамм, ноты планируются заранее (Web Audio).
import { Rng } from '../world/rng';

export const TRACKS = ['menu', 'day', 'night', 'dungeon', 'boss'] as const;
export type Track = (typeof TRACKS)[number];

const MAJOR_PENT = [0, 2, 4, 7, 9];
const MINOR_PENT = [0, 3, 5, 7, 10];
const HARM_MINOR = [0, 2, 3, 5, 7, 8, 11];

interface TrackDef {
  bpm: number;
  /** MIDI-нота тоники. */
  root: number;
  scale: number[];
  /** Вероятность ноты мелодии на восьмую. */
  density: number;
  lead: OscillatorType;
  /** Шаг баса в шестнадцатых. */
  bassEvery: number;
  /** Ступени аккордов по тактам. */
  chords: number[];
}

const DEFS: Record<Track, TrackDef> = {
  menu: {
    bpm: 76,
    root: 57,
    scale: MINOR_PENT,
    density: 0.45,
    lead: 'triangle',
    bassEvery: 8,
    chords: [0, 3, 2, 4],
  },
  day: {
    bpm: 96,
    root: 60,
    scale: MAJOR_PENT,
    density: 0.6,
    lead: 'square',
    bassEvery: 8,
    chords: [0, 3, 4, 2],
  },
  night: {
    bpm: 70,
    root: 57,
    scale: MINOR_PENT,
    density: 0.3,
    lead: 'triangle',
    bassEvery: 16,
    chords: [0, 2, 3, 1],
  },
  dungeon: {
    bpm: 62,
    root: 50,
    scale: MINOR_PENT,
    density: 0.22,
    lead: 'triangle',
    bassEvery: 16,
    chords: [0, 1, 0, 3],
  },
  boss: {
    bpm: 132,
    root: 52,
    scale: HARM_MINOR,
    density: 0.75,
    lead: 'square',
    bassEvery: 4,
    chords: [0, 5, 3, 4],
  },
};

const STEPS = 64;

export interface Pattern {
  def: TrackDef;
  /** MIDI-ноты по шестнадцатым, null — пауза. */
  lead: (number | null)[];
  bass: (number | null)[];
  /** Аккорд на такт (3 ноты). */
  pads: number[][];
}

function note(def: TrackDef, degree: number, octave: number): number {
  const n = def.scale.length;
  const d = ((degree % n) + n) % n;
  const o = Math.floor(degree / n);
  return def.root + (octave + o) * 12 + (def.scale[d] ?? 0);
}

/** Петля трека: одна и та же для трека, зависит только от его номера. */
export function makePattern(track: Track): Pattern {
  const def = DEFS[track];
  const rng = new Rng(0x5eed + TRACKS.indexOf(track) * 7919);
  const lead: (number | null)[] = [];
  const bass: (number | null)[] = [];
  let deg = 2;
  for (let i = 0; i < STEPS; i++) {
    const chord = def.chords[Math.floor(i / 16)] ?? 0;
    bass.push(i % def.bassEvery === 0 ? note(def, chord, -1) : null);
    if (i % 2 === 0 && rng.next() < def.density) {
      deg = Math.max(-2, Math.min(9, deg + Math.round(rng.next() * 4 - 2)));
      // На сильную долю — нота аккорда
      lead.push(note(def, i % 16 === 0 ? chord + 2 : deg, 0));
    } else lead.push(null);
  }
  const pads = def.chords.map((c) => [note(def, c, -1), note(def, c + 2, -1), note(def, c + 4, -1)]);
  return { def, lead, bass, pads };
}

const freq = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

function voice(
  ctx: BaseAudioContext,
  out: AudioNode,
  wave: OscillatorType,
  midi: number,
  t: number,
  dur: number,
  vol: number,
): void {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = wave;
  o.frequency.setValueAtTime(freq(midi), t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + Math.min(0.03, dur / 4));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.05);
}

/** Проигрыватель: планирует ноты на 0,3 с вперёд; tick вызывается таймером. */
export class MusicPlayer {
  private pattern: Pattern | null = null;
  private track: Track | null = null;
  private step = 0;
  private next = 0;
  private lead: BiquadFilterNode;

  constructor(
    private ctx: BaseAudioContext,
    private out: AudioNode,
  ) {
    this.lead = ctx.createBiquadFilter();
    this.lead.type = 'lowpass';
    this.lead.frequency.value = 1800;
    this.lead.connect(out);
  }

  get current(): Track | null {
    return this.track;
  }

  setTrack(t: Track | null): void {
    if (t === this.track) return;
    this.track = t;
    this.pattern = t ? makePattern(t) : null;
    this.step = 0;
    this.next = this.ctx.currentTime + 0.1;
  }

  tick(): void {
    const p = this.pattern;
    if (!p) return;
    const stepDur = 60 / p.def.bpm / 4;
    // После долгой паузы не догоняем пропущенное
    if (this.next < this.ctx.currentTime) this.next = this.ctx.currentTime + 0.05;
    while (this.next < this.ctx.currentTime + 0.3) {
      const i = this.step % STEPS;
      const t = this.next;
      const ln = p.lead[i];
      if (ln != null) voice(this.ctx, this.lead, p.def.lead, ln, t, stepDur * 1.8, 0.06);
      const bn = p.bass[i];
      if (bn != null) voice(this.ctx, this.out, 'triangle', bn, t, stepDur * p.def.bassEvery * 0.9, 0.13);
      if (i % 16 === 0)
        for (const m of p.pads[i / 16] ?? [])
          voice(this.ctx, this.out, 'sine', m + 12, t, stepDur * 16, 0.025);
      this.step++;
      this.next += stepDur;
    }
  }
}
