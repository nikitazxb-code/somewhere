// Процедурное подземелье: BSP-комнаты и коридоры. Чистая функция от (seed, площадка).
import { TileId } from '../art/tiles';
import { CHUNK, NO_OBJECT } from './chunk';
import { hashCoords, Rng } from './rng';
import type { Point } from './siteLayout';

/** Размер подземелья в тайлах: 2×2 чанка. */
export const DUNGEON_SIZE = CHUNK * 2;
const MIN_LEAF = 10;
const MAX_MOBS = 20;
/** Обычные обитатели подземелий и мини-боссы. */
const DUNGEON_MOBS = ['bat', 'slime', 'cultist', 'skeleton'] as const;
const BOSSES = ['slime_king', 'cultist_chief'] as const;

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

export function generateDungeon(seed: number, siteId: number): DungeonPlan {
  const S = DUNGEON_SIZE;
  const rng = new Rng(hashCoords(seed, siteId, 0, 0xd00));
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
  const boss = BOSSES[rng.int(0, BOSSES.length - 1)] as string;
  const bc = center(bossRoom);
  mobs.push({ ...bc, mob: boss, boss: true });
  chests.push({ x: bc.x, y: bossRoom.y + 1, id: `d${siteId}b`, table: 'chest_boss' });
  let chestN = 0;
  for (const r of rooms) {
    if (r === first || r === bossRoom) continue;
    const roll = rng.next();
    if (roll < 0.75) {
      const mob = DUNGEON_MOBS[rng.int(0, DUNGEON_MOBS.length - 1)] as string;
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
    mobs.push({ ...inside(bossRoom), mob: 'bat', boss: false });
  return { size: S, ground, objects, rooms, start, exit, mobs, chests, bossKey: `d${siteId}` };
}
