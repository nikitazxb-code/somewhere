// Живность для настроения: бабочки днём над травой, светлячки ночью в лесах и на болотах.
// Чисто визуально: не сталкивается, не сохраняется, не влияет на мир.
import Phaser from 'phaser';
import { PALETTE } from '../art/palette';
import { TEX } from '../art/textures';
import { TILE } from '../art/tiles';
import { Biome } from '../world/biomes';
import type { Rng } from '../world/rng';

/** Сколько существ одновременно на экране. */
const MAX_CRITTERS = 8;
const SPAWN_INTERVAL = 0.7;
/** Над всеми сущностями (их глубина — y в пикселях мира). */
const DEPTH = 1e6;
/** Кадры текстуры: бабочка (два взмаха) и светлячок. */
const FRAME_FIREFLY = 2;

const BUTTERFLY_BIOMES: ReadonlySet<number> = new Set([Biome.plains, Biome.forest, Biome.hills]);
const FIREFLY_BIOMES: ReadonlySet<number> = new Set([
  Biome.forest,
  Biome.denseForest,
  Biome.swamp,
  Biome.plains,
]);
const WING_COLORS = [PALETTE.flowerYellow, PALETTE.white, PALETTE.flowerBlue, PALETTE.flowerRed];

type Kind = 'butterfly' | 'firefly';

interface Critter {
  sprite: Phaser.GameObjects.Image;
  kind: Kind;
  age: number;
  life: number;
  vx: number;
  vy: number;
  phase: number;
}

export class Ambient {
  private list: Critter[] = [];
  private acc = 0;

  constructor(
    private scene: Phaser.Scene,
    private rng: Rng,
    /** Биом в тайле. */
    private biomeAt: (tx: number, ty: number) => number,
  ) {}

  /** hour — час суток; off — в подземелье или во время боя с боссом. */
  update(dt: number, view: Phaser.Geom.Rectangle, hour: number, off: boolean): void {
    for (const c of this.list) if (c.sprite.visible) this.step(c, dt, view);
    if (off) {
      for (const c of this.list) c.sprite.setVisible(false);
      return;
    }
    this.acc += dt;
    if (this.acc < SPAWN_INTERVAL) return;
    this.acc = 0;
    const kind: Kind | null =
      hour >= 7 && hour < 19 ? 'butterfly' : hour >= 21 || hour < 4 ? 'firefly' : null;
    if (!kind) return;
    if (this.list.filter((c) => c.sprite.visible).length >= MAX_CRITTERS) return;
    const x = view.x + this.rng.next() * view.width;
    const y = view.y + this.rng.next() * view.height;
    const biome = this.biomeAt(Math.floor(x / TILE), Math.floor(y / TILE));
    if (!(kind === 'butterfly' ? BUTTERFLY_BIOMES : FIREFLY_BIOMES).has(biome)) return;
    this.spawn(kind, x, y);
  }

  private spawn(kind: Kind, x: number, y: number): void {
    let c = this.list.find((k) => !k.sprite.visible);
    if (!c) {
      if (this.list.length >= MAX_CRITTERS) return;
      c = {
        sprite: this.scene.add.image(0, 0, TEX.critter, 0).setDepth(DEPTH),
        kind,
        age: 0,
        life: 0,
        vx: 0,
        vy: 0,
        phase: 0,
      };
      this.list.push(c);
    }
    const r = this.rng;
    const a = r.next() * Math.PI * 2;
    const speed = kind === 'butterfly' ? 14 + r.next() * 10 : 4 + r.next() * 5;
    Object.assign(c, {
      kind,
      age: 0,
      life: kind === 'butterfly' ? 7 + r.next() * 6 : 6 + r.next() * 6,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      phase: r.next() * 10,
    });
    c.sprite
      .setPosition(Math.round(x), Math.round(y))
      .setFrame(kind === 'butterfly' ? 0 : FRAME_FIREFLY)
      .setAlpha(0)
      .setVisible(true);
    if (kind === 'butterfly')
      c.sprite.setTint(WING_COLORS[r.int(0, WING_COLORS.length - 1)] ?? PALETTE.white);
    else c.sprite.clearTint();
  }

  private step(c: Critter, dt: number, view: Phaser.Geom.Rectangle): void {
    c.age += dt;
    c.phase += dt;
    const s = c.sprite;
    if (c.age >= c.life || !view.contains(s.x, s.y)) {
      s.setVisible(false);
      return;
    }
    // Порхание: синусоида поперёк пути, светлячки ещё и медленно поворачивают
    const wobble = c.kind === 'butterfly' ? Math.sin(c.phase * 7) * 18 : Math.sin(c.phase * 1.3) * 6;
    const turn = c.kind === 'firefly' ? 0.4 * dt : 0.15 * dt * Math.sin(c.phase);
    const vx = c.vx * Math.cos(turn) - c.vy * Math.sin(turn);
    c.vy = c.vx * Math.sin(turn) + c.vy * Math.cos(turn);
    c.vx = vx;
    const len = Math.hypot(c.vx, c.vy) || 1;
    s.x += (c.vx + (-c.vy / len) * wobble) * dt;
    s.y += (c.vy + (c.vx / len) * wobble) * dt;
    const fade = Math.min(1, c.age / 0.8, (c.life - c.age) / 0.8);
    if (c.kind === 'butterfly') {
      s.setFrame(Math.floor(c.phase * 8) % 2).setAlpha(fade);
    } else {
      s.setAlpha(fade * (0.45 + 0.55 * Math.abs(Math.sin(c.phase * 2.2))));
    }
  }

  destroy(): void {
    for (const c of this.list) c.sprite.destroy();
    this.list = [];
  }
}
