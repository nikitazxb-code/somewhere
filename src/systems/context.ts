import type Phaser from 'phaser';
import type { InputHub } from '../input/InputHub';
import type { PlatformService } from '../platform/PlatformService';
import type { AudioEngine } from '../audio/AudioEngine';
import type { GameSave } from './save/saveFormat';
import type { SaveManager } from './SaveManager';

/** Общие сервисы игры, доступные сценам через реестр. */
export interface GameContext {
  platform: PlatformService;
  input: InputHub;
  /** Отношение реальных пикселей к CSS-пикселям. */
  dpr: number;
  /** Пользовательский множитель интерфейса (настройки). */
  uiScale: number;
  seed: number;
  /** Seed, как его ввёл игрок. */
  seedText: string;
  saves: SaveManager;
  audio: AudioEngine;
  /** Сохранённая игра для «Продолжить»; null — новая игра. */
  resume: GameSave | null;
  /** Имя героя (пролог), подставляется в реплики. */
  heroName: string;
}

const KEY = 'ctx';

export function setContext(game: Phaser.Game, ctx: GameContext): void {
  game.registry.set(KEY, ctx);
}

export function getContext(scene: Phaser.Scene): GameContext {
  const ctx = scene.registry.get(KEY) as GameContext | undefined;
  if (!ctx) throw new Error('GameContext не задан');
  return ctx;
}
