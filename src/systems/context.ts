import type Phaser from 'phaser';
import type { InputHub } from '../input/InputHub';
import type { PlatformService } from '../platform/PlatformService';

/** Общие сервисы игры, доступные сценам через реестр. */
export interface GameContext {
  platform: PlatformService;
  input: InputHub;
  /** Отношение реальных пикселей к CSS-пикселям. */
  dpr: number;
  /** Пользовательский множитель интерфейса (настройки, позже). */
  uiScale: number;
  seed: number;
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
