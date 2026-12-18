// Основная тема из файла. Играет чисто, а сбои (заикание, «хруст», скачок высоты,
// обрывок задом наперёд, замедление) изредка подмешиваются тихим слоем поверх неё.
import { Rng } from '../world/rng';

export type ThemeMood = 'menu' | 'day' | 'night';

/** Насколько вперёд планируются куски (с). */
const LOOKAHEAD = 0.6;
/** Короткие затухания на стыках кусков, чтобы не щёлкало (с). */
const FADE = 0.004;
/** Наплыв конца трека на его начало при зацикливании (с). */
const LOOP_CROSSFADE = 3;
/** Порог тишины по амплитуде (около −50 дБ). */
const SILENCE = 0.003;

/** Шанс, что на чистый кусок наложится сбой. */
const GLITCH_CHANCE: Record<ThemeMood, number> = { menu: 0.22, day: 0.15, night: 0.25 };
/** Громкость слоя сбоев относительно чистой музыки. */
const GLITCH_MIX = 0.28;
/** Длина чистого куска (с). */
const SEGMENT_MIN = 4;
const SEGMENT_MAX = 9;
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

/**
 * Слышимая часть трека [start, end) в секундах: без тишины и паддинга кодека
 * по краям, чтобы цикл не «замолкал» на стыке.
 */
export function audibleRange(
  channels: readonly Float32Array[],
  sampleRate: number,
  threshold = SILENCE,
): { start: number; end: number } {
  const n = channels[0]?.length ?? 0;
  const loud = (i: number) => channels.some((c) => Math.abs(c[i] ?? 0) > threshold);
  let a = 0;
  while (a < n && !loud(a)) a++;
  let b = n - 1;
  while (b > a && !loud(b)) b--;
  if (a >= b) return { start: 0, end: n / sampleRate };
  return { start: a / sampleRate, end: (b + 1) / sampleRate };
}

export class GlitchTheme {
  private buffer: AudioBuffer | null = null;
  private pos = 0;
  /** Границы цикла (слышимая часть трека) и длина наплыва. */
  private loopStart = 0;
  private loopEnd = 0;
  private crossfade = 0;
  /** Следующий кусок — начало трека, входит наплывом такой длины. */
  private fadeInNext = 0;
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
    const ch: Float32Array[] = [];
    for (let i = 0; i < b.numberOfChannels; i++) ch.push(b.getChannelData(i));
    const r = audibleRange(ch, b.sampleRate);
    this.loopStart = r.start;
    this.loopEnd = r.end;
    this.crossfade = Math.min(LOOP_CROSSFADE, (r.end - r.start) / 4);
    this.pos = r.start;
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

  /** Чистый кусок, иногда с тихим сбоем поверх. Возвращает длительность в секундах. */
  private segment(at: number): number {
    const start = this.pos;
    const dur = this.play(at, this.rng.float(SEGMENT_MIN, SEGMENT_MAX));
    if (dur > 1 && this.rng.next() < GLITCH_CHANCE[this.mood]) {
      // Сбой в случайный момент куска, на том же месте трека — звучит как «эхо» музыки
      const k = this.rng.float(0.2, dur - 0.8);
      this.glitch(at + k, start + k);
    }
    return dur;
  }

  /** Слой сбоя поверх чистой музыки; на основную дорожку не влияет. */
  private glitch(at: number, pos: number): void {
    const r = this.rng;
    const mix = GLITCH_MIX * r.float(0.6, 1);
    switch (r.int(0, 4)) {
      case 0: {
        // Заикание: короткий обрывок пару раз подряд
        const slice = r.float(0.05, 0.12);
        const reps = r.int(2, 3);
        for (let i = 0; i < reps; i++) this.source(at + i * slice, pos, slice, 1, 'clean', mix);
        return;
      }
      case 1:
        // «Хруст»: тот же звук, но грубо квантованный
        this.source(at, pos, r.float(0.15, 0.45), 1, 'crush', mix * 0.7);
        return;
      case 2:
        // Скачок высоты
        this.source(at, pos, r.float(0.15, 0.35), r.pick([0.5, 0.75, 1.5]), 'clean', mix);
        return;
      case 3:
        // Замедление, как у тянущейся плёнки
        this.source(at, pos, r.float(0.3, 0.5), 1, 'clean', mix, 0.4);
        return;
      default:
        this.reversed(at, pos, r.float(0.12, 0.25), mix);
    }
  }

  /**
   * Обычное воспроизведение с текущего места. У конца трека играет хвост
   * с затуханием, а начало вступает поверх него наплывом (бесшовный цикл).
   */
  private play(at: number, len: number): number {
    const xf = this.crossfade;
    const fadeIn = this.fadeInNext || FADE;
    this.fadeInNext = 0;
    const left = this.loopEnd - this.pos;
    if (left > len + xf) {
      this.source(at, this.pos, len, 1, 'clean', 1, undefined, undefined, fadeIn, FADE);
      this.pos += len;
      return len;
    }
    // Хвост до конца; следующий кусок начнётся за xf до его окончания
    this.source(at, this.pos, left, 1, 'clean', 1, undefined, undefined, fadeIn, xf);
    this.pos = this.loopStart;
    this.fadeInNext = xf;
    return Math.max(0.05, left - xf);
  }

  private source(
    at: number,
    offset: number,
    dur: number,
    rate: number,
    route: Route,
    level: number,
    endRate?: number,
    buffer?: AudioBuffer,
    fadeIn?: number,
    fadeOut?: number,
  ): void {
    const s = this.ctx.createBufferSource();
    s.buffer = buffer ?? this.buffer;
    s.playbackRate.setValueAtTime(rate, at);
    if (endRate !== undefined) s.playbackRate.linearRampToValueAtTime(endRate, at + dur);
    // Слой сбоя входит и уходит мягче, чем стык чистых кусков
    const fade = level < 1 ? Math.min(0.02, dur / 4) : FADE;
    const fi = Math.min(fadeIn ?? fade, dur / 2);
    const fo = Math.min(fadeOut ?? fade, dur - fi);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(level, at + fi);
    g.gain.setValueAtTime(level, at + Math.max(fi, dur - fo));
    g.gain.linearRampToValueAtTime(0.0001, at + dur);
    s.connect(g).connect(route === 'crush' ? this.crusher : this.filter);
    s.start(at, offset, dur * rate + 0.01);
    s.stop(at + dur + 0.02);
    this.live.add(s);
    s.onended = () => this.live.delete(s);
  }

  /** Обрывок задом наперёд: копия маленького куска в отдельный буфер. */
  private reversed(at: number, pos: number, dur: number, level: number): void {
    const b = this.buffer as AudioBuffer;
    const len = Math.min(Math.floor(dur * b.sampleRate), Math.floor((b.duration - pos) * b.sampleRate));
    if (len < 64) return;
    const from = Math.floor(pos * b.sampleRate);
    const rev = this.ctx.createBuffer(b.numberOfChannels, len, b.sampleRate);
    for (let ch = 0; ch < b.numberOfChannels; ch++) {
      const src = b.getChannelData(ch);
      const dst = rev.getChannelData(ch);
      for (let i = 0; i < len; i++) dst[i] = src[from + len - 1 - i] ?? 0;
    }
    this.source(at, 0, len / b.sampleRate, 1, 'clean', level, undefined, rev);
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
