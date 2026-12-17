import Phaser from 'phaser';
import { PALETTE } from '../art/palette';
import { TEX } from '../art/textures';
import type { Weather } from '../systems/dayNight';

const DEPTH = -10;
const MAX_NIGHT = 0.62;
const DROPS = 70;
/** Скорость смены погоды (доля в секунду). */
const FADE = 0.35;

export interface SkyState {
  /** Темнота 0–1. */
  dark: number;
  weather: Weather;
  /** Центр света (герой) в пикселях экрана. */
  light: { x: number; y: number };
}

/** Ночь, дождь и туман поверх мира, под интерфейсом. Дёшево: прямоугольники и линии. */
export class SkyOverlay {
  private light: Phaser.GameObjects.Image;
  private sides: Phaser.GameObjects.Rectangle[];
  private mist: Phaser.GameObjects.Rectangle;
  private rainGfx: Phaser.GameObjects.Graphics;
  private drops: { x: number; y: number; s: number }[] = [];
  private rainK = 0;
  private fogK = 0;

  constructor(scene: Phaser.Scene) {
    this.light = scene.add.image(0, 0, TEX.nightLight).setDepth(DEPTH);
    this.sides = [0, 1, 2, 3].map(() =>
      scene.add.rectangle(0, 0, 1, 1, PALETTE.night, 1).setOrigin(0).setDepth(DEPTH),
    );
    this.mist = scene.add
      .rectangle(0, 0, 1, 1, PALETTE.mist, 0)
      .setOrigin(0)
      .setDepth(DEPTH + 1);
    this.rainGfx = scene.add.graphics().setDepth(DEPTH + 2);
    // Капли раскиданы детерминированно: равномерная сетка со сдвигом
    for (let i = 0; i < DROPS; i++)
      this.drops.push({
        x: ((i * 37) % DROPS) / DROPS,
        y: ((i * 53) % DROPS) / DROPS,
        s: 0.8 + ((i * 7) % 5) / 10,
      });
  }

  update(dt: number, w: number, h: number, u: number, sky: SkyState): void {
    const toward = (v: number, target: number) =>
      v < target ? Math.min(target, v + FADE * dt) : Math.max(target, v - FADE * dt);
    this.rainK = toward(this.rainK, sky.weather === 'rain' ? 1 : 0);
    this.fogK = toward(this.fogK, sky.weather === 'fog' ? 1 : 0);

    // Ночь: светлое пятно у героя, вокруг сплошная темнота
    const a = MAX_NIGHT * sky.dark;
    const r = Math.round(Math.min(w, h) * (0.5 - 0.12 * sky.dark));
    const lx = Math.round(sky.light.x - r);
    const ly = Math.round(sky.light.y - r);
    const show = a > 0.01;
    this.light
      .setVisible(show)
      .setAlpha(a)
      .setDisplaySize(r * 2, r * 2)
      .setPosition(lx + r, ly + r);
    const rects: [number, number, number, number][] = [
      [0, 0, w, Math.max(0, ly)],
      [0, ly + 2 * r, w, Math.max(0, h - ly - 2 * r)],
      [0, ly, Math.max(0, lx), 2 * r],
      [lx + 2 * r, ly, Math.max(0, w - lx - 2 * r), 2 * r],
    ];
    this.sides.forEach((s, i) => {
      const [x, y, rw, rh] = rects[i] ?? [0, 0, 0, 0];
      s.setVisible(show && rw > 0 && rh > 0)
        .setAlpha(a)
        .setPosition(x, y)
        .setSize(rw, rh);
    });

    this.mist
      .setSize(w, h)
      .setVisible(this.fogK > 0.01)
      .setAlpha(0.34 * this.fogK);

    const g = this.rainGfx;
    g.clear();
    if (this.rainK <= 0.01) return;
    g.lineStyle(Math.max(1, Math.round(u)), PALETTE.rain, 0.55 * this.rainK);
    const len = 12 * u;
    for (const d of this.drops) {
      d.y += dt * 1.4 * d.s;
      d.x -= dt * 0.18 * d.s;
      if (d.y > 1) d.y -= 1;
      if (d.x < 0) d.x += 1;
      const x = d.x * w;
      const y = d.y * h;
      g.lineBetween(x, y, x - len * 0.13, y + len);
    }
  }
}
