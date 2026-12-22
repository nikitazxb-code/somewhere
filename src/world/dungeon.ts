// Процедурное подземелье: BSP-комнаты и коридоры. Чистая функция от (seed, площадка).
import { TileId } from '../art/tiles';
import { Biome, type BiomeId } from './biomes';
import { CHUNK, NO_OBJECT } from './chunk';
import { hashCoords, Rng } from './rng';
import type { Point } from './siteLayout';

/** Размер подземелья в тайлах: 2×2 чанка. */
export const DUNGEON_SIZE = CHUNK * 2;
const MIN_LEAF = 10;
const MAX_MOBS = 20;

/** Вид подземелья: обитатели, хранитель и убранство. */
export const DUNGEON_THEMES = ['cave', 'crypt', 'cult'] as const;
export type DungeonTheme = (typeof DUNGEON_THEMES)[number];

interface ThemeDef {
  mobs: readonly string[];
  bosses: readonly string[];
  /** Свита хранителя. */
  guard: string;
}

const THEMES: Record<DungeonTheme, ThemeDef> = {
  cave: { mobs: ['bat', 'slime', 'spider', 'goblin'], bosses: ['slime_king', 'giant_spider'], guard: 'bat' },
  crypt: {
    mobs: ['skeleton', 'skeleton_archer', 'ghost', 'bat'],
    bosses: ['skeleton_lord'],
    guard: 'ghost',
  },
  cult: { mobs: ['cultist', 'skeleton', 'bat', 'rotling'], bosses: ['cultist_chief'], guard: 'cultist' },
};

/** Вид подземелья по местности у входа: горы — пещеры, пустоши — склепы, леса — храмы культа. */
export function themeForBiome(biome: BiomeId): DungeonTheme {
  switch (biome) {
    case Biome.wasteland:
    case Biome.snow:
      return 'crypt';
    case Biome.forest:
    case Biome.denseForest:
    case Biome.plains:
      return 'cult';
    default:
      return 'cave';
  }
}

/** Все мобы и хранители, которые могут встретиться в подземельях (для проверки данных). */
export function dungeonMobIds(): string[] {
  const ids = new Set<string>();
  for (const t of Object.values(THEMES)) for (const id of [...t.mobs, ...t.bosses, t.guard]) ids.add(id);
  return [...ids];
}

export interface Room {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface DungeonPlan {
  size: number;
  ground: Uint8Array;
  /** Объекты: NO_OBJECT или id тайла + 1, как в чанках. */
  objects: Uint8Array;
  rooms: Room[];
  /** Где появляется герой, и лестница наверх. */
  start: Point;
  exit: Point;
  mobs: (Point & { mob: string; boss: boolean })[];
  chests: (Point & { id: string; table: string })[];
  /** id мини-босса (для списка побеждённых). */
  bossKey: string;
  theme: DungeonTheme;
}

interface Leaf extends Room {
  a?: Leaf;
  b?: Leaf;
  room?: Room;
}

function split(leaf: Leaf, rng: Rng, depth: number): void {
  if (depth <= 0) return;
  const canH = leaf.h >= MIN_LEAF * 2;
  const canV = leaf.w >= MIN_LEAF * 2;
  if (!canH && !canV) return;
  const vertical = canV && (!canH || leaf.w > leaf.h || (leaf.w === leaf.h && rng.next() < 0.5));
  if (vertical) {
    const cut = rng.int(MIN_LEAF, leaf.w - MIN_LEAF);
    leaf.a = { x: leaf.x, y: leaf.y, w: cut, h: leaf.h };
    leaf.b = { x: leaf.x + cut, y: leaf.y, w: leaf.w - cut, h: leaf.h };
  } else {
    const cut = rng.int(MIN_LEAF, leaf.h - MIN_LEAF);
    leaf.a = { x: leaf.x, y: leaf.y, w: leaf.w, h: cut };
    leaf.b = { x: leaf.x, y: leaf.y + cut, w: leaf.w, h: leaf.h - cut };
  }
  split(leaf.a, rng, depth - 1);
  split(leaf.b, rng, depth - 1);
}

function center(r: Room): Point {
  return { x: r.x + (r.w >> 1), y: r.y + (r.h >> 1) };
}

/** Любая комната поддерева (для соединения коридором). */
function anyRoom(leaf: Leaf, rng: Rng): Room {
  if (leaf.room) return leaf.room;
  const kids = [leaf.a, leaf.b].filter((k): k is Leaf => !!k);
  return anyRoom(kids[rng.int(0, kids.length - 1)] as Leaf, rng);
}

export function generateDungeon(seed: number, siteId: number, theme?: DungeonTheme): DungeonPlan {
  const S = DUNGEON_SIZE;
  const rng = new Rng(hashCoords(seed, siteId, 0, 0xd00));
  const kind: DungeonTheme =
    theme ?? (DUNGEON_THEMES[hashCoords(seed, siteId, 1, 0xd01) % DUNGEON_THEMES.length] as DungeonTheme);
  const th = THEMES[kind];
  const floor = new Uint8Array(S * S);
  const root: Leaf = { x: 1, y: 1, w: S - 2, h: S - 2 };
  split(root, rng, 4);

  const rooms: Room[] = [];
  const carve = (x: number, y: number) => {
    if (x > 0 && y > 0 && x < S - 1 && y < S - 1) floor[y * S + x] = 1;
  };
  const makeRooms = (leaf: Leaf) => {
    if (leaf.a || leaf.b) {
      if (leaf.a) makeRooms(leaf.a);
      if (leaf.b) makeRooms(leaf.b);
      return;
    }
    const w = rng.int(5, Math.max(5, leaf.w - 3));
    const h = rng.int(5, Math.max(5, leaf.h - 3));
    const x = leaf.x + rng.int(1, Math.max(1, leaf.w - w - 1));
    const y = leaf.y + rng.int(1, Math.max(1, leaf.h - h - 1));
    leaf.room = { x, y, w, h };
    rooms.push(leaf.room);
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) carve(xx, yy);
  };
  makeRooms(root);

  // Коридоры шириной 2 между поддеревьями: Г-образные
  const connect = (leaf: Leaf) => {
    if (!leaf.a || !leaf.b) return;
    connect(leaf.a);
    connect(leaf.b);
    const p = center(anyRoom(leaf.a, rng));
    const q = center(anyRoom(leaf.b, rng));
    const horizFirst = rng.next() < 0.5;
    const corner = horizFirst ? { x: q.x, y: p.y } : { x: p.x, y: q.y };
    for (const [a, b] of [
      [p, corner],
      [corner, q],
    ] as const) {
      for (let x = Math.min(a.x, b.x); x <= Math.max(a.x, b.x); x++)
        for (let y = Math.min(a.y, b.y); y <= Math.max(a.y, b.y); y++) {
          carve(x, y);
          carve(x + 1, y);
          carve(x, y + 1);
          carve(x + 1, y + 1);
        }
    }
  };
  connect(root);

  const ground = new Uint8Array(S * S).fill(TileId.void);
  const objects = new Uint8Array(S * S).fill(NO_OBJECT);
  const isFloor = (x: number, y: number) => x >= 0 && y >= 0 && x < S && y < S && floor[y * S + x] === 1;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      if (floor[i]) {
        ground[i] = rng.next() < 0.25 ? TileId.dungeonFloor2 : TileId.dungeonFloor;
        continue;
      }
      // Стена там, где рядом пол
      let wall = false;
      for (let dy = -1; dy <= 1 && !wall; dy++)
        for (let dx = -1; dx <= 1; dx++) if (isFloor(x + dx, y + dy)) wall = true;
      if (wall) {
        ground[i] = TileId.dungeonFloor;
        objects[i] = TileId.dungeonWall + 1;
      }
    }

  // Вход — первая комната, мини-босс — самая дальняя от входа
  const first = rooms[0] as Room;
  const exit = { x: first.x + (first.w >> 1), y: first.y };
  objects[exit.y * S + exit.x] = TileId.stairsUp + 1;
  const start = { x: exit.x, y: Math.min(first.y + 2, first.y + first.h - 1) };
  const c0 = center(first);
  let bossRoom = first;
  let far = -1;
  for (const r of rooms) {
    const c = center(r);
    const d = Math.hypot(c.x - c0.x, c.y - c0.y);
    if (d > far) {
      far = d;
      bossRoom = r;
    }
  }

  const mobs: DungeonPlan['mobs'] = [];
  const chests: DungeonPlan['chests'] = [];
  const inside = (r: Room) => ({
    x: r.x + rng.int(1, Math.max(1, r.w - 2)),
    y: r.y + rng.int(1, Math.max(1, r.h - 2)),
  });
  const boss = th.bosses[rng.int(0, th.bosses.length - 1)] as string;
  const bc = center(bossRoom);
  mobs.push({ ...bc, mob: boss, boss: true });
  chests.push({ x: bc.x, y: bossRoom.y + 1, id: `d${siteId}b`, table: 'chest_boss' });
  let chestN = 0;
  for (const r of rooms) {
    if (r === first || r === bossRoom) continue;
    const roll = rng.next();
    if (roll < 0.75) {
      const mob = th.mobs[rng.int(0, th.mobs.length - 1)] as string;
      const n = rng.int(1, 3);
      for (let k = 0; k < n && mobs.length < MAX_MOBS; k++) mobs.push({ ...inside(r), mob, boss: false });
    }
    if (rng.next() < 0.35 && chestN < 3)
      chests.push({ ...inside(r), id: `d${siteId}c${chestN++}`, table: 'chest_dungeon' });
    // Ящики и бочки в углах (не перекрывают проходы: угол комнаты внутри стен)
    if (rng.next() < 0.5) objects[r.y * S + r.x] = (rng.next() < 0.5 ? TileId.crate : TileId.barrel) + 1;
  }
  // Охрана мини-босса
  for (let k = 0; k < 2 && mobs.length < MAX_MOBS; k++)
    mobs.push({ ...inside(bossRoom), mob: th.guard, boss: false });
  decorate({ S, floor, ground, objects, rooms, start, exit, mobs, chests, bossRoom, theme: kind }, rng);
  return { size: S, ground, objects, rooms, start, exit, mobs, chests, bossKey: `d${siteId}`, theme: kind };
}

interface DecorCtx {
  S: number;
  floor: Uint8Array;
  ground: Uint8Array;
  objects: Uint8Array;
  rooms: Room[];
  start: Point;
  exit: Point;
  mobs: Point[];
  chests: Point[];
  bossRoom: Room;
  theme: DungeonTheme;
}

/**
 * Убранство: факелы на стенах, лужи, обломки, кости и предметы по теме.
 * Непроходимое ставится только туда, где вокруг 3×3 чистый пол без других объектов и точек появления:
 * такой одиночный предмет всегда можно обойти, проходы не перекрываются.
 */
function decorate(c: DecorCtx, rng: Rng): void {
  const { S, floor, objects } = c;
  const at = (x: number, y: number) => y * S + x;
  const isFloor = (x: number, y: number) => x >= 0 && y >= 0 && x < S && y < S && floor[at(x, y)] === 1;
  const reserved = new Uint8Array(S * S);
  for (const p of [c.start, c.exit, ...c.mobs, ...c.chests])
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const x = p.x + dx;
        const y = p.y + dy;
        if (x >= 0 && y >= 0 && x < S && y < S) reserved[at(x, y)] = dx === 0 && dy === 0 ? 2 : 1;
      }
  /** Проходимое украшение: пол без объекта и не на самой точке появления. */
  const soft = (x: number, y: number, o: number): boolean => {
    if (!isFloor(x, y) || objects[at(x, y)] !== NO_OBJECT || reserved[at(x, y)] === 2) return false;
    objects[at(x, y)] = o + 1;
    return true;
  };
  /** Непроходимое: свободная окрестность 3×3. */
  const solid = (x: number, y: number, o: number): boolean => {
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx;
        const yy = y + dy;
        if (!isFloor(xx, yy) || objects[at(xx, yy)] !== NO_OBJECT || reserved[at(xx, yy)]) return false;
      }
    objects[at(x, y)] = o + 1;
    return true;
  };
  const anyIn = (r: Room) => ({ x: r.x + rng.int(0, r.w - 1), y: r.y + rng.int(0, r.h - 1) });

  // Факелы: на стенах, у которых снизу пол (видимая грань), не два подряд
  for (let y = 0; y < S - 1; y++)
    for (let x = 1; x < S - 1; x++) {
      if (objects[at(x, y)] !== TileId.dungeonWall + 1 || !isFloor(x, y + 1)) continue;
      if (objects[at(x - 1, y)] === TileId.wallTorch + 1) continue;
      if (rng.next() < 0.1) objects[at(x, y)] = TileId.wallTorch + 1;
    }

  for (const r of c.rooms) {
    for (let i = rng.int(0, 2); i > 0; i--) {
      const p = anyIn(r);
      soft(p.x, p.y, TileId.puddle);
    }
    for (let i = rng.int(0, 2); i > 0; i--) {
      const p = anyIn(r);
      soft(p.x, p.y, TileId.rubble);
    }
    const corners: Point[] = [
      { x: r.x, y: r.y },
      { x: r.x + r.w - 1, y: r.y },
      { x: r.x, y: r.y + r.h - 1 },
      { x: r.x + r.w - 1, y: r.y + r.h - 1 },
    ];
    switch (c.theme) {
      case 'crypt': {
        for (let i = rng.int(1, 3); i > 0; i--) {
          const p = anyIn(r);
          soft(p.x, p.y, TileId.bones);
        }
        // Надгробия рядом у верхней стены
        if (rng.next() < 0.6)
          for (let x = r.x + 1; x < r.x + r.w - 1; x += 2) solid(x, r.y + 1, TileId.grave);
        for (const p of corners) if (rng.next() < 0.4) soft(p.x, p.y, TileId.web);
        break;
      }
      case 'cave': {
        for (let i = rng.int(0, 2); i > 0; i--) {
          const p = anyIn(r);
          solid(p.x, p.y, rng.next() < 0.3 ? TileId.crystal : TileId.rock);
        }
        for (let i = rng.int(0, 2); i > 0; i--) {
          const p = anyIn(r);
          soft(p.x, p.y, TileId.mushrooms);
        }
        for (const p of corners) if (rng.next() < 0.3) soft(p.x, p.y, TileId.web);
        break;
      }
      case 'cult': {
        // Ковровая дорожка через всю комнату и колонны по углам
        if (r.w >= 7) {
          const cx = r.x + (r.w >> 1);
          for (let y = r.y; y < r.y + r.h; y++) soft(cx, y, TileId.rug);
        }
        if (r.w >= 7 && r.h >= 7)
          for (const p of corners)
            solid(p.x + (p.x === r.x ? 1 : -1), p.y + (p.y === r.y ? 1 : -1), TileId.pillar);
        if (rng.next() < 0.5) {
          const p = anyIn(r);
          soft(p.x, p.y, TileId.bones);
        }
        break;
      }
    }
  }
  // Алтарь у хранителя (кроме пещер)
  if (c.theme !== 'cave') {
    const b = c.bossRoom;
    const cx = b.x + (b.w >> 1);
    if (!solid(cx - 2, b.y + 1, TileId.altar)) solid(cx + 2, b.y + 1, TileId.altar);
  }
}
