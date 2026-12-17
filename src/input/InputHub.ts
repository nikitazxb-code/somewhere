import { Emitter } from '../platform/Emitter';
import type { Vec2 } from './moveVector';
import { defaultBindings, type KeyBindings } from './keyBindings';

export type InputScheme = 'keyboard' | 'mouse' | 'touch';
export type InputAction = 'attack' | 'action' | 'dodge' | 'quick';

/**
 * Общее состояние ввода. Пишут его клавиатура (GameScene) и указатели (UIScene),
 * читает герой. Схема управления переключается по последнему вводу.
 */
export class InputHub {
  scheme: InputScheme;
  readonly schemeChanged = new Emitter<InputScheme>();

  keys: Vec2 = { x: 0, y: 0 };
  stick: Vec2 = { x: 0, y: 0 };
  /** Позиция мыши в пикселях экрана игры. */
  mouseScreen: Vec2 | null = null;
  /** Точка последнего клика ЛКМ (одноразовая): не теряется, даже если клик короче кадра. */
  clickScreen: Vec2 | null = null;
  /** ЛКМ зажата: герой идёт к курсору. */
  mouseHeld = false;
  /** Направление прицела на экране для уворота мышью. */
  aimScreen: Vec2 | null = null;

  /** Зажатые клавиши (KeyboardEvent.code). */
  readonly held = new Set<string>();
  /** Раскладка клавиатуры (из настроек). */
  bindings: KeyBindings = defaultBindings();

  private queued = new Set<InputAction>();

  constructor(initial: InputScheme) {
    this.scheme = initial;
  }

  setScheme(s: InputScheme): void {
    if (s === this.scheme) return;
    this.scheme = s;
    this.schemeChanged.emit(s);
  }

  press(a: InputAction): void {
    this.queued.add(a);
  }

  /** Забрать одноразовое действие (true один раз после нажатия). */
  consume(a: InputAction): boolean {
    return this.queued.delete(a);
  }

  /** Сброс всего ввода (пауза, потеря фокуса). */
  reset(): void {
    this.keys = { x: 0, y: 0 };
    this.held.clear();
    this.stick = { x: 0, y: 0 };
    this.mouseHeld = false;
    this.clickScreen = null;
    this.queued.clear();
  }
}

/** Начальная схема: touch на устройствах с грубым указателем. */
export function detectInitialScheme(): InputScheme {
  if (typeof window === 'undefined') return 'keyboard';
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  return coarse || navigator.maxTouchPoints > 0 ? 'touch' : 'keyboard';
}
