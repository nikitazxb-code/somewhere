// Живность для настроения: бабочки днём, светлячки ночью, круги на воде, листопад в лесу, стайки птиц.
// Чисто визуально: не сталкивается, не сохраняется, не влияет на мир.
import Phaser from 'phaser';
import { PALETTE } from '../art/palette';
import { TEX } from '../art/textures';
import { TILE } from '../art/tiles';
import { Biome } from '../world/biomes';
import type { Rng } from '../world/rng';

/** Сколько существ одновременно на экране. */
const MAX_CRITTERS = 16;
const SPAWN_INTERVAL = 0.45;
/** Птицы: проверка раз в столько секунд и шанс стайки. */
const BIRD_INTERVAL = 18;
const BIRD_CHANCE = 0.5;
/** Над всеми сущностями (их глубина — y в пикселях мира). */
const DEPTH = 1e6;

const FRAME = { butterfly: 0, firefly: 2, ripple: 3, leaf: 5, bird: 6 } as const;

const BUTTERFLY_BIOMES: ReadonlySet<number> = new Set([Biome.plains, Biome.forest, Biome.hills]);
const FIREFLY_BIOMES: ReadonlySet<number> = new Set([
  Biome.forest,
  Biome.denseForest,
  Biome.swamp,
  Biome.plains,
]);
const LEAF_BIOMES: ReadonlySet<number> = new Set([Biome.forest, Biome.denseForest]);
const WATER_BIOMES: ReadonlySet<number> = new Set([Biome.water, Biome.river]);
const WING_COLORS = [PALETTE.flowerYellow, PALETTE.white, PALETTE.flowerBlue, PALETTE.flowerRed];
const LEAF_COLORS = [PALETTE.leafLight, PALETTE.flowerYellow, PALETTE.leaf, PALETTE.dirt];

type Kind = keyof typeof FRAME;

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
  private birdAcc = 0;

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
    const day = hour >= 7 && hour < 19;
    const night = hour >= 21 || hour < 4;
    this.birdAcc += dt;
    if (this.birdAcc >= BIRD_INTERVAL) {
      this.birdAcc = 0;
      if (day && this.rng.next() < BIRD_CHANCE) this.flock(view);
    }
    this.acc += dt;
    if (this.acc < SPAWN_INTERVAL) return;
    this.acc = 0;
    if (this.active() >= MAX_CRITTERS) return;
    const x = view.x + this.rng.next() * view.width;
    const y = view.y + this.rng.next() * view.height;
    const biome = this.biomeAt(Math.floor(x / TILE), Math.floor(y / TILE));
    const r = this.rng.next();
    let kind: Kind | null = null;
    if (WATER_BIOMES.has(biome)) kind = r < 0.7 ? 'ripple' : null;
    else if (LEAF_BIOMES.has(biome) && r < 0.4) kind = 'leaf';
    else if (day && BUTTERFLY_BIOMES.has(biome)) kind = r < 0.7 ? 'butterfly' : null;
    else if (night && FIREFLY_BIOMES.has(biome)) kind = 'firefly';
    if (kind) this.spawn(kind, x, y);
  }

  private active(): number {
    let n = 0;
    for (const c of this.list) if (c.sprite.visible) n++;
    return n;
  }

  /** Стайка из 3–5 птиц пролетает через экран от края к краю. */
  private flock(view: Phaser.Geom.Rectangle): void {
    const r = this.rng;
    const fromLeft = r.next() < 0.5;
    const x0 = fromLeft ? view.x + 2 : view.right - 2;
    const y0 = view.y + view.height * (0.15 + r.next() * 0.5);
    const vx = (fromLeft ? 1 : -1) * (55 + r.next() * 15);
    const vy = (r.next() - 0.5) * 20;
    const n = r.int(3, 5);
    for (let i = 0; i < n; i++) {
      const c = this.spawn('bird', x0 - Math.sign(vx) * i * 9, y0 + (i % 2 ? 7 : -7) * Math.ceil(i / 2));
      if (!c) break;
      c.vx = vx;
      c.vy = vy;
      c.life = (view.width + 60) / Math.abs(vx);
    }
  }

  private spawn(kind: Kind, x: number, y: number): Critter | null {
    let c = this.list.find((k) => !k.sprite.visible);
    if (!c) {
      if (this.list.length >= MAX_CRITTERS) return null;
      c = {
        sprite: this.scene.add.image(0, 0, TEX.critter, 0),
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
    const speed = kind === 'butterfly' ? 14 + r.next() * 10 : kind === 'firefly' ? 4 + r.next() * 5 : 0;
    const LIFE: Record<Kind, number> = {
      butterfly: 7 + r.next() * 6,
      firefly: 6 + r.next() * 6,
      ripple: 1.4,
      leaf: 5 + r.next() * 3,
      bird: 0,
    };
    Object.assign(c, {
      kind,
      age: 0,
      life: LIFE[kind],
      vx: Math.cos(a) * speed,
      vy: kind === 'leaf' ? 9 + r.next() * 5 : Math.sin(a) * speed,
      phase: r.next() * 10,
    });
    c.sprite
      .setPosition(Math.round(x), Math.round(y))
      .setFrame(FRAME[kind])
      .setAlpha(kind === 'bird' ? 1 : 0)
      .setVisible(true)
      // Круги — на самой воде, под сущностями
      .setDepth(kind === 'ripple' ? 0 : DEPTH);
    const pal = kind === 'butterfly' ? WING_COLORS : kind === 'leaf' ? LEAF_COLORS : null;
    if (pal) c.sprite.setTint(pal[r.int(0, pal.length - 1)] ?? PALETTE.white);
    else c.sprite.clearTint();
    return c;
  }

  private step(c: Critter, dt: number, view: Phaser.Geom.Rectangle): void {
    c.age += dt;
    c.phase += dt;
    const s = c.sprite;
    // Птицы появляются у самого края экрана, им даём запас
    const m = c.kind === 'bird' ? 60 : 0;
    const inView = s.x >= view.x - m && s.x <= view.right + m && s.y >= view.y - m && s.y <= view.bottom + m;
    if (c.age >= c.life || !inView) {
      s.setVisible(false);
      return;
    }
    const fade = Math.min(1, c.age / 0.8, (c.life - c.age) / 0.8);
    if (c.kind === 'ripple') {
      const k = c.age / c.life;
      s.setFrame(k < 0.45 ? FRAME.ripple : FRAME.ripple + 1).setAlpha(1 - k);
      return;
    }
    if (c.kind === 'bird') {
      s.x += c.vx * dt;
      s.y += c.vy * dt;
      s.setFrame(FRAME.bird + (Math.floor(c.phase * 6) % 2));
      return;
    }
    if (c.kind === 'leaf') {
      // Лист падает, качаясь из стороны в сторону
      s.x += Math.sin(c.phase * 2.4) * 14 * dt;
      s.y += c.vy * dt;
      s.setAlpha(fade);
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
    if (c.kind === 'butterfly') s.setFrame(FRAME.butterfly + (Math.floor(c.phase * 8) % 2)).setAlpha(fade);
    else s.setAlpha(fade * (0.45 + 0.55 * Math.abs(Math.sin(c.phase * 2.2))));
  }

  destroy(): void {
    for (const c of this.list) c.sprite.destroy();
    this.list = [];
  }
}
