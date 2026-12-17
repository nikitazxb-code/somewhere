import type { PlatformService } from '../platform/PlatformService';
import { MusicPlayer, type Track } from './music';
import { playSfx, type Sfx } from './sfx';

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
    this.player.setTrack(this.wanted);
    this.apply();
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
      if (!this.timer) this.timer = setInterval(() => this.player?.tick(), TICK_MS);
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
    playSfx(ctx, this.sfxGain, name, now);
  }

  setTrack(track: Track | null): void {
    if (track === this.wanted) return;
    this.wanted = track;
    const ctx = this.ctx;
    const g = this.musicGain;
    if (!ctx || !g || !this.player) return;
    // Короткое затухание и новая петля
    const t = ctx.currentTime;
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(g.gain.value, t);
    g.gain.linearRampToValueAtTime(0.0001, t + 0.4);
    g.gain.linearRampToValueAtTime(this.volume.music * 0.8, t + 1.6);
    this.player.setTrack(track);
  }
}
