import type { PlatformService } from '../platform/PlatformService';
import { MusicPlayer, type Track } from './music';
import { playSfx, type Sfx } from './sfx';
import { GlitchTheme, loadTheme, type ThemeMood } from './glitchTheme';
import { Rng } from '../world/rng';

/** Основная тема лежит в бандле и грузится после первого касания. */
const THEME_URL = './music/theme.mp3';
/** Треки, которые играет основная тема (остальные синтезируются). */
const THEME_TRACKS: Partial<Record<Track, ThemeMood>> = { menu: 'menu', day: 'day', night: 'night' };
/** Доля звуков, которые «ошибаются»: повтор или не та высота. */
const SFX_GLITCH = 0.07;

/** Один и тот же эффект не чаще, чем раз в столько секунд. */
const SFX_GAP = 0.035;
const TICK_MS = 100;

type AudioCtor = typeof AudioContext;

/**
 * Звук и музыка через Web Audio. Подчиняется площадке: при выключенном звуке
 * и на паузе контекст приостановлен и ничего не планируется. Стартует после первого касания.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private player: MusicPlayer | null = null;
  private theme: GlitchTheme | null = null;
  private rng = new Rng((Date.now() ^ 0x5f3d) >>> 0);
  private timer: ReturnType<typeof setInterval> | null = null;
  private paused = false;
  private wanted: Track | null = null;
  private volume = { music: 0.6, sfx: 0.8 };
  private last = new Map<Sfx, number>();

  constructor(private platform: PlatformService) {
    platform.onAudioChange(() => this.apply());
  }

  /** Звук разрешён площадкой и игра не на паузе. */
  get enabled(): boolean {
    return this.platform.isAudioEnabled() && !this.paused;
  }

  /** Первое касание или клавиша игрока: создать контекст (браузеры требуют жест). */
  unlock(): void {
    if (this.ctx) {
      this.apply();
      return;
    }
    const w = window as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
    const Ctor = w.AudioContext ?? w.webkitAudioContext;
    if (!Ctor) return;
    try {
      this.ctx = new Ctor();
    } catch {
      return;
    }
    const ctx = this.ctx;
    const master = ctx.createGain();
    master.connect(ctx.destination);
    this.musicGain = ctx.createGain();
    this.sfxGain = ctx.createGain();
    this.musicGain.connect(master);
    this.sfxGain.connect(master);
    this.player = new MusicPlayer(ctx, this.musicGain);
    this.theme = new GlitchTheme(ctx, this.musicGain);
    this.route();
    this.apply();
    // Пока тема грузится, играет синтезированный трек
    loadTheme(ctx, THEME_URL)
      .then((b) => {
        this.theme?.setBuffer(b);
        this.route();
      })
      .catch(() => undefined);
  }

  setVolumes(music: number, sfx: number): void {
    this.volume = { music, sfx };
    this.apply();
  }

  /** Пауза площадки или реклама. */
  pause(): void {
    this.paused = true;
    this.apply();
  }

  resume(): void {
    this.paused = false;
    this.apply();
  }

  private apply(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    this.musicGain?.gain.setTargetAtTime(this.volume.music * 0.8, t, 0.05);
    this.sfxGain?.gain.setTargetAtTime(this.volume.sfx, t, 0.02);
    if (this.enabled) {
      void ctx.resume().catch(() => undefined);
      if (!this.timer)
        this.timer = setInterval(() => {
          this.player?.tick();
          this.theme?.tick();
        }, TICK_MS);
    } else {
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
      void ctx.suspend().catch(() => undefined);
    }
  }

  play(name: Sfx): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || !this.enabled || this.volume.sfx <= 0) return;
    const now = ctx.currentTime;
    if (now - (this.last.get(name) ?? -1) < SFX_GAP) return;
    this.last.set(name, now);
    const r = this.rng.next();
    if (r < SFX_GLITCH / 2) {
      // Заело: звук повторяется 2–3 раза подряд
      const reps = this.rng.int(2, 3);
      for (let i = 0; i < reps; i++) playSfx(ctx, this.sfxGain, name, now + i * 0.055);
    } else if (r < SFX_GLITCH) playSfx(ctx, this.sfxGain, name, now, this.rng.pick([0.5, 0.7, 1.6, 2.2]));
    else playSfx(ctx, this.sfxGain, name, now);
  }

  /** Кто играет: основная тема (если загружена и трек её) или синтезатор. */
  private route(): void {
    const mood = this.wanted ? THEME_TRACKS[this.wanted] : undefined;
    if (mood && this.theme?.ready) {
      this.player?.setTrack(null);
      this.theme.setMood(mood);
      this.theme.start();
    } else {
      this.theme?.stop();
      this.player?.setTrack(this.wanted);
    }
  }

  setTrack(track: Track | null): void {
    if (track === this.wanted) return;
    const prev = this.wanted;
    this.wanted = track;
    const ctx = this.ctx;
    const g = this.musicGain;
    if (!ctx || !g || !this.player) return;
    const themeBoth = this.theme?.ready && prev && track && THEME_TRACKS[prev] && THEME_TRACKS[track];
    // Смена дня и ночи у темы — без перезапуска, только другой фильтр
    if (!themeBoth) {
      const t = ctx.currentTime;
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.linearRampToValueAtTime(0.0001, t + 0.4);
      g.gain.linearRampToValueAtTime(this.volume.music * 0.8, t + 1.6);
    }
    this.route();
  }
}
