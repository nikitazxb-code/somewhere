// Основная тема из файла, проигрываемая кусками со сбоями: заикание, остановка плёнки,
// перескоки, «хруст», выпадения, скачки высоты и обрывки задом наперёд.
import { Rng } from '../world/rng';

export type ThemeMood = 'menu' | 'day' | 'night';

/** Насколько вперёд планируются куски (с). */
const LOOKAHEAD = 0.6;
/** Короткие затухания на стыках кусков, чтобы не щёлкало (с). */
const FADE = 0.004;

const GLITCH_CHANCE: Record<ThemeMood, number> = { menu: 0.28, day: 0.2, night: 0.32 };
/** Ночью тема глуше: срез высоких частот. */
const CUTOFF: Record<ThemeMood, number> = { menu: 9000, day: 12000, night: 1400 };

type Route = 'clean' | 'crush';

/** Ступенчатая кривая: грубое квантование сигнала («битый» звук). */
function crushCurve(levels: number): Float32Array<ArrayBuffer> {
  const n = 1024;
  const c = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = Math.round(x * levels) / levels;
  }
  return c;
}

export class GlitchTheme {
  private buffer: AudioBuffer | null = null;
  private pos = 0;
  private next = 0;
  private playing = false;
  private mood: ThemeMood = 'day';
  private rng = new Rng((Date.now() ^ 0x51ab) >>> 0);
  private live = new Set<AudioBufferSourceNode>();
  private out: GainNode;
  private filter: BiquadFilterNode;
  private crusher: WaveShaperNode;

  constructor(
    private ctx: BaseAudioContext,
    dest: AudioNode,
  ) {
    this.out = ctx.createGain();
    this.out.connect(dest);
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = CUTOFF.day;
    this.filter.connect(this.out);
    this.crusher = ctx.createWaveShaper();
    this.crusher.curve = crushCurve(5);
    const crushGain = ctx.createGain();
    crushGain.gain.value = 0.7;
    this.crusher.connect(crushGain).connect(this.filter);
  }

  get ready(): boolean {
    return this.buffer !== null;
  }

  get active(): boolean {
    return this.playing;
  }

  setBuffer(b: AudioBuffer): void {
    this.buffer = b;
  }

  setMood(m: ThemeMood): void {
    this.mood = m;
    this.filter.frequency.setTargetAtTime(CUTOFF[m], this.ctx.currentTime, 0.8);
  }

  start(): void {
    if (this.playing || !this.buffer) return;
    this.playing = true;
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setValueAtTime(0.0001, t);
    this.out.gain.exponentialRampToValueAtTime(1, t + 1.2);
    this.next = t + 0.05;
  }

  stop(): void {
    if (!this.playing) return;
    this.playing = false;
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setValueAtTime(this.out.gain.value, t);
    this.out.gain.linearRampToValueAtTime(0.0001, t + 0.4);
    for (const s of this.live)
      try {
        s.stop(t + 0.45);
      } catch {
        // уже остановлен
      }
    this.live.clear();
  }

  /** Планирует куски наперёд; вызывается таймером. */
  tick(): void {
    if (!this.playing || !this.buffer) return;
    // После долгой паузы не догоняем пропущенное
    if (this.next < this.ctx.currentTime) this.next = this.ctx.currentTime + 0.05;
    while (this.next < this.ctx.currentTime + LOOKAHEAD) this.next += this.segment(this.next);
  }

  /** Обычный кусок или сбой. Возвращает длительность в секундах. */
  private segment(at: number): number {
    if (this.rng.next() < GLITCH_CHANCE[this.mood]) return this.glitch(at);
    return this.play(at, this.rng.float(1.5, 5));
  }

  private glitch(at: number): number {
    const r = this.rng;
    switch (r.int(0, 6)) {
      case 0: {
        // Заикание: один обрывок несколько раз подряд
        const slice = r.float(0.04, 0.16);
        const reps = r.int(3, 8);
        for (let i = 0; i < reps; i++) this.source(at + i * slice, this.pos, slice, 1, 'clean');
        this.advance(slice);
        return reps * slice;
      }
      case 1: {
        // Остановка плёнки: звук замедляется и глохнет
        const dur = r.float(0.4, 0.8);
        this.source(at, this.pos, dur, 1, 'clean', 0.12);
        this.advance(dur * 0.55);
        return dur + r.float(0.05, 0.2);
      }
      case 2: {
        // Перескок: щелчок «хруста» и продолжение с другого места
        this.source(at, this.pos, 0.03, 1, 'crush');
        this.advance(r.float(-3, 6));
        return 0.03;
      }
      case 3: {
        const dur = r.float(0.4, 1.4);
        this.source(at, this.pos, dur, 1, 'crush');
        this.advance(dur);
        return dur;
      }
      case 4: {
        // Выпадение сигнала
        const dur = r.float(0.06, 0.25);
        this.advance(dur);
        return dur;
      }
      case 5: {
        const rate = r.pick([0.5, 0.75, 1.5, 2]);
        const dur = r.float(0.25, 0.7);
        this.source(at, this.pos, dur, rate, r.next() < 0.5 ? 'crush' : 'clean');
        this.advance(dur * rate);
        return dur;
      }
      default:
        return this.reversed(at, r.float(0.15, 0.4));
    }
  }

  /** Обычное воспроизведение с текущего места. */
  private play(at: number, len: number): number {
    const b = this.buffer as AudioBuffer;
    const dur = Math.min(len, b.duration - this.pos);
    this.source(at, this.pos, dur, 1, 'clean');
    this.advance(dur);
    return dur;
  }

  private advance(sec: number): void {
    const d = (this.buffer as AudioBuffer).duration;
    this.pos = (((this.pos + sec) % d) + d) % d;
    // У самого конца — сразу в начало, без огрызка
    if (d - this.pos < 0.05) this.pos = 0;
  }

  private source(
    at: number,
    offset: number,
    dur: number,
    rate: number,
    route: Route,
    endRate?: number,
    buffer?: AudioBuffer,
  ): void {
    const s = this.ctx.createBufferSource();
    s.buffer = buffer ?? this.buffer;
    s.playbackRate.setValueAtTime(rate, at);
    if (endRate !== undefined) s.playbackRate.linearRampToValueAtTime(endRate, at + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(1, at + FADE);
    g.gain.setValueAtTime(1, at + Math.max(FADE, dur - FADE));
    g.gain.linearRampToValueAtTime(0.0001, at + dur);
    s.connect(g).connect(route === 'crush' ? this.crusher : this.filter);
    s.start(at, offset, dur * rate + 0.01);
    s.stop(at + dur + 0.02);
    this.live.add(s);
    s.onended = () => this.live.delete(s);
  }

  /** Обрывок задом наперёд: копия маленького куска в отдельный буфер. */
  private reversed(at: number, dur: number): number {
    const b = this.buffer as AudioBuffer;
    const len = Math.min(Math.floor(dur * b.sampleRate), Math.floor((b.duration - this.pos) * b.sampleRate));
    if (len < 64) return this.play(at, 1);
    const from = Math.floor(this.pos * b.sampleRate);
    const rev = this.ctx.createBuffer(b.numberOfChannels, len, b.sampleRate);
    for (let ch = 0; ch < b.numberOfChannels; ch++) {
      const src = b.getChannelData(ch);
      const dst = rev.getChannelData(ch);
      for (let i = 0; i < len; i++) dst[i] = src[from + len - 1 - i] ?? 0;
    }
    const real = len / b.sampleRate;
    this.source(at, 0, real, 1, 'clean', undefined, rev);
    this.advance(real);
    return real;
  }
}

/**
 * Загрузка темы из бандла. Декодируется в 24 кГц: меньше памяти на телефоне,
 * а «лоу-фай» звучание подходит сбоям.
 */
export async function loadTheme(ctx: BaseAudioContext, url: string): Promise<AudioBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`theme ${res.status}`);
  const data = await res.arrayBuffer();
  const w = window as unknown as { OfflineAudioContext?: typeof OfflineAudioContext };
  if (w.OfflineAudioContext) {
    try {
      return await new w.OfflineAudioContext(2, 1, 24000).decodeAudioData(data.slice(0));
    } catch {
      // Ниже — обычное декодирование
    }
  }
  return ctx.decodeAudioData(data);
}
