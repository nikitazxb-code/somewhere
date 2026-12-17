// Планировка построек: чистые функции от (seed, площадка). Результат — клетки тайлов и точки сущностей.
import { TileId } from '../art/tiles';
import { hashCoords, Rng } from './rng';

export const SITE_KINDS = [
  'village',
  'camp',
  'ruins',
  'tower',
  'shrine',
  'dungeon',
  'boss_forest',
  'boss_wastes',
  'boss_swamp',
  'monolith',
] as const;
export type SiteKind = (typeof SITE_KINDS)[number];

/** Радиус площадки в тайлах: в нём убираются деревья и не проходят дороги. */
export const SITE_RADIUS: Record<SiteKind, number> = {
  village: 16,
  camp: 6,
  ruins: 6,
  tower: 5,
  shrine: 3,
  dungeon: 4,
  boss_forest: 12,
  boss_wastes: 12,
  boss_swamp: 12,
  monolith: 11,
};

/** Сюжетные площадки: арены боссов с осколками и Монолит. */
export const QUEST_KINDS = ['boss_forest', 'boss_wastes', 'boss_swamp', 'monolith'] as const;
export type QuestKind = (typeof QUEST_KINDS)[number];

/** Босс каждой сюжетной площадки (id из data/bosses.json). */
export const ARENA_BOSS: Record<QuestKind, string> = {
  boss_forest: 'ent',
  boss_wastes: 'skeleton_king',
  boss_swamp: 'swamp_queen',
  monolith: 'lord_null',
};

export interface Site {
  /** Номер площадки в плане мира (стабилен для seed). */
  id: number;
  kind: SiteKind;
  /** Центр в тайлах. */
  x: number;
  y: number;
  r: number;
}

/** Клетка штампа: земля и/или объект; объект -1 — убрать то, что было. */
export interface StampCell {
  x: number;
  y: number;
  g?: number;
  o?: number;
}

export type NpcRole = 'elder' | 'trader' | 'innkeeper' | 'villager';

export interface Point {
  x: number;
  y: number;
}

export interface SiteLayout {
  cells: StampCell[];
  npcs: (Point & { role: NpcRole; n: number })[];
  /** Сундуки: id уникален в мире (для сохранения открытых). */
  chests: (Point & { id: string; table: string })[];
  /** Охрана: моб по биому или конкретный id. */
  guards: (Point & { mob: string | null })[];
  fires: Point[];
  /** Вход в подземелье, святилище, дверь трактира. */
  entrance: Point | null;
  shrine: Point | null;
  inn: Point | null;
  /** Двери жилых домов деревни (ночью жители уходят туда). */
  homes: Point[];
  /** Арена: где появляется босс. */
  boss: (Point & { id: string }) | null;
  /** Монолит (финал). */
  monolith: Point | null;
}

function emptyLayout(): SiteLayout {
  return {
    cells: [],
    npcs: [],
    chests: [],
    guards: [],
    fires: [],
    entrance: null,
    shrine: null,
    inn: null,
    homes: [],
    boss: null,
    monolith: null,
  };
}

/** Генератор планировки площадки (не зависит от порядка загрузки чанков). */
export function siteRng(seed: number, site: Site, salt = 0): Rng {
  return new Rng(hashCoords(seed, site.x, site.y, 7000 + site.id * 16 + salt));
}

export function layoutSite(seed: number, site: Site): SiteLayout {
  const rng = siteRng(seed, site);
  switch (site.kind) {
    case 'village':
      return village(site, rng);
    case 'camp':
      return camp(site, rng);
    case 'ruins':
      return ruins(site, rng);
    case 'tower':
      return tower(site, rng);
    case 'shrine':
      return shrine(site);
    case 'dungeon':
      return dungeonEntrance(site);
    case 'boss_forest':
      return forestRuins(site, rng);
    case 'boss_wastes':
      return fortress(site, rng);
    case 'boss_swamp':
      return swampTemple(site, rng);
    case 'monolith':
      return monolith(site, rng);
  }
}

/** Штамп с удобными методами в координатах относительно центра. */
class Stamp {
  readonly out = emptyLayout();
  private seen = new Map<number, StampCell>();

  constructor(
    private cx: number,
    private cy: number,
  ) {}

  private cell(dx: number, dy: number): StampCell {
    const x = this.cx + dx;
    const y = this.cy + dy;
    const key = (y & 0xffff) * 65536 + (x & 0xffff);
    let c = this.seen.get(key);
    if (!c) {
      c = { x, y };
      this.seen.set(key, c);
      this.out.cells.push(c);
    }
    return c;
  }

  ground(dx: number, dy: number, g: number): void {
    this.cell(dx, dy).g = g;
  }

  object(dx: number, dy: number, o: number): void {
    this.cell(dx, dy).o = o;
  }

  /** Убрать объект (дерево, камень), землю не трогать. */
  clear(dx: number, dy: number): void {
    const c = this.cell(dx, dy);
    if (c.o === undefined) c.o = -1;
  }

  /** Расчистить круг. */
  clearCircle(r: number): void {
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r) this.clear(x, y);
  }

  at(dx: number, dy: number): Point {
    return { x: this.cx + dx, y: this.cy + dy };
  }
}

/** Дом: ряды крыши, свес и стена с дверью посередине. Возвращает тайл двери. */
function house(s: Stamp, x0: number, y0: number, w: number, h: number): Point {
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let o: number = TileId.roof;
      if (y === h - 2) o = TileId.roofEdge;
      if (y === h - 1) o = TileId.wall;
      s.object(x0 + x, y0 + y, o);
      s.ground(x0 + x, y0 + y, TileId.plank);
    }
  const door = x0 + (w >> 1);
  s.object(door, y0 + h - 1, TileId.door);
  // Окна по бокам от двери, дверь не перекрываем
  for (const wx of [x0 + 1, x0 + w - 2])
    if (w >= 4 && wx !== door) s.object(wx, y0 + h - 1, TileId.wallWindow);
  // Дорожка от двери
  s.ground(door, y0 + h, TileId.road);
  s.clear(door, y0 + h);
  return { x: door, y: y0 + h };
}

function village(site: Site, rng: Rng): SiteLayout {
  const s = new Stamp(site.x, site.y);
  const r = site.r;
  s.clearCircle(r);
  // Площадь с колодцем и улицы крестом
  for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) s.ground(x, y, TileId.cobble);
  for (let d = 4; d < r; d++)
    for (let w = -1; w <= 0; w++) {
      s.ground(w, d, TileId.road);
      s.ground(w, -d, TileId.road);
      s.ground(d, w, TileId.road);
      s.ground(-d, w, TileId.road);
    }
  s.object(0, 0, TileId.well);
  // Ларёк торговца на краю площади
  s.object(-2, -3, TileId.stall);
  s.out.npcs.push({ ...s.at(-2, -2), role: 'trader', n: 0 });
  s.out.npcs.push({ ...s.at(2, 1), role: 'elder', n: 0 });

  // Четверти: в одной трактир, в остальных дома; дальний дом — если помещается
  const quads: [number, number][] = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];
  const innQuad = rng.int(0, 3);
  quads.forEach(([sx, sy], qi) => {
    const inn = qi === innQuad;
    const w = inn ? 6 : rng.int(4, 5);
    const h = inn ? 4 : 3;
    const x0 = sx > 0 ? 4 : -3 - w;
    const y0 = sy > 0 ? 4 : -3 - h;
    const door = house(s, x0, y0, w, h);
    if (inn) {
      s.out.inn = { x: site.x + door.x, y: site.y + door.y };
      s.out.npcs.push({ ...s.at(door.x + 1, door.y), role: 'innkeeper', n: 0 });
      s.out.fires.push(s.at(door.x - 2, door.y));
    } else {
      s.out.homes.push({ x: site.x + door.x, y: site.y + door.y });
      if (rng.next() < 0.6)
        s.object(sx > 0 ? x0 + w : x0 - 1, y0 + h - 1, rng.next() < 0.5 ? TileId.barrel : TileId.crate);
    }
    const fw = rng.int(4, 5);
    const fx = sx > 0 ? x0 + w + 2 : x0 - 2 - fw;
    if (Math.max(Math.abs(fx), Math.abs(fx + fw - 1)) <= r - 2 && rng.next() < 0.75) {
      const d = house(s, fx, y0, fw, 3);
      s.out.homes.push({ x: site.x + d.x, y: site.y + d.y });
    }
  });
  // Огородики с изгородью по углам
  for (const [sx, sy] of quads) {
    if (rng.next() < 0.5) continue;
    const y = sy * (r - 4);
    for (let x = 3; x <= 6; x++) s.object(sx * x, y, TileId.fence);
  }
  const villagers = rng.int(3, 5);
  for (let i = 0; i < villagers; i++) {
    const a = rng.next() * Math.PI * 2;
    s.out.npcs.push({
      ...s.at(Math.round(Math.cos(a) * 2), Math.round(Math.sin(a) * 2) + 5),
      role: 'villager',
      n: i,
    });
  }
  return s.out;
}

function camp(site: Site, rng: Rng): SiteLayout {
  const s = new Stamp(site.x, site.y);
  s.clearCircle(site.r);
  for (let y = -3; y <= 3; y++)
    for (let x = -3; x <= 3; x++) if (x * x + y * y <= 10 && rng.next() < 0.8) s.ground(x, y, TileId.dirt);
  const tents: [number, number][] = [
    [-3, -2],
    [3, -2],
    [0, -4],
  ];
  for (const [x, y] of tents) s.object(x, y, TileId.tent);
  s.object(-3, 2, TileId.crate);
  s.object(3, 2, TileId.barrel);
  s.out.fires.push(s.at(0, 0));
  s.out.chests.push({ ...s.at(0, -2), id: `c${site.id}`, table: 'chest_camp' });
  s.out.guards.push({ ...s.at(0, 2), mob: 'bandit' });
  return s.out;
}

function ruins(site: Site, rng: Rng): SiteLayout {
  const s = new Stamp(site.x, site.y);
  s.clearCircle(site.r);
  for (let y = -3; y <= 3; y++)
    for (let x = -3; x <= 3; x++) {
      if (rng.next() < 0.7) s.ground(x, y, TileId.cobble);
      const edge = Math.abs(x) === 3 || Math.abs(y) === 3;
      if (!edge) continue;
      const corner = Math.abs(x) === 3 && Math.abs(y) === 3;
      if (corner) s.object(x, y, TileId.pillar);
      else if (rng.next() < 0.6 && !(x === 0 && y === 3)) s.object(x, y, TileId.ruinWall);
    }
  s.out.chests.push({ ...s.at(0, 0), id: `c${site.id}`, table: 'chest_ruins' });
  s.out.guards.push({ ...s.at(0, 5), mob: 'skeleton' });
  return s.out;
}

function tower(site: Site, rng: Rng): SiteLayout {
  const s = new Stamp(site.x, site.y);
  s.clearCircle(site.r);
  for (let y = -2; y <= 1; y++) for (let x = -2; x <= 1; x++) s.object(x, y, TileId.towerWall);
  for (let x = -2; x <= 1; x++) s.ground(x, 2, TileId.cobble);
  s.object(rng.next() < 0.5 ? -3 : 2, 1, TileId.barrel);
  s.out.chests.push({ ...s.at(0, 2), id: `c${site.id}`, table: 'chest_small' });
  s.out.guards.push({ ...s.at(0, 4), mob: null });
  return s.out;
}

function shrine(site: Site): SiteLayout {
  const s = new Stamp(site.x, site.y);
  s.clearCircle(site.r);
  for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) s.ground(x, y, TileId.cobble);
  s.object(0, -1, TileId.shrine);
  s.out.shrine = s.at(0, 0);
  return s.out;
}

function dungeonEntrance(site: Site): SiteLayout {
  const s = new Stamp(site.x, site.y);
  s.clearCircle(site.r);
  // Скальная арка: камни слева, справа и сверху, вход посередине
  for (let x = -2; x <= 2; x++) s.object(x, -1, TileId.boulder);
  s.object(-2, 0, TileId.boulder);
  s.object(2, 0, TileId.boulder);
  s.object(-1, 0, TileId.pillar);
  s.object(1, 0, TileId.pillar);
  s.ground(0, 0, TileId.rockGround);
  s.object(0, 0, TileId.entrance);
  for (let x = -1; x <= 1; x++) s.ground(x, 1, TileId.cobble);
  s.out.entrance = s.at(0, 0);
  return s.out;
}

/** Арена: расчищенный круг, босс в центре. */
function arena(site: Site, kind: QuestKind): Stamp {
  const s = new Stamp(site.x, site.y);
  s.clearCircle(site.r);
  s.out.boss = { ...s.at(0, -2), id: ARENA_BOSS[kind] };
  return s;
}

/** Осколок Леса: заросшие руины, обломки стен по кругу. */
function forestRuins(site: Site, rng: Rng): SiteLayout {
  const s = arena(site, 'boss_forest');
  for (let y = -9; y <= 9; y++)
    for (let x = -9; x <= 9; x++) {
      const d = Math.hypot(x, y);
      if (d <= 8 && rng.next() < 0.55) s.ground(x, y, TileId.cobble);
      else if (d <= 9) s.ground(x, y, TileId.forestFloor);
    }
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const x = Math.round(Math.cos(a) * 9);
    const y = Math.round(Math.sin(a) * 9);
    // Вход с юга, остальное — обломки с промежутками
    if (y >= 8 && Math.abs(x) <= 2) continue;
    if (i % 4 === 0) s.object(x, y, TileId.pillar);
    else if (rng.next() < 0.6) s.object(x, y, TileId.ruinWall);
  }
  return s.out;
}

/** Осколок Пустоши: крепость, стены кольцом и ворота на юге. */
function fortress(site: Site, rng: Rng): SiteLayout {
  const s = arena(site, 'boss_wastes');
  for (let y = -9; y <= 9; y++)
    for (let x = -9; x <= 9; x++) {
      const edge = Math.max(Math.abs(x), Math.abs(y));
      if (edge < 9) s.ground(x, y, rng.next() < 0.15 ? TileId.rockGround : TileId.cobble);
      else if (!(y === 9 && Math.abs(x) <= 1)) s.object(x, y, TileId.towerWall);
      else s.ground(x, y, TileId.cobble);
    }
  for (const [x, y] of [
    [-6, -6],
    [6, -6],
    [-6, 5],
    [6, 5],
  ] as const)
    s.object(x, y, TileId.pillar);
  s.out.fires.push(s.at(-3, 10), s.at(3, 10));
  return s.out;
}

/** Осколок Болота: затопленный храм, вода вокруг и мостки к центру. */
function swampTemple(site: Site, rng: Rng): SiteLayout {
  const s = arena(site, 'boss_swamp');
  for (let y = -11; y <= 11; y++)
    for (let x = -11; x <= 11; x++) {
      const d = Math.hypot(x, y);
      if (d > 11) continue;
      if (d <= 7) s.ground(x, y, rng.next() < 0.2 ? TileId.swampGround : TileId.cobble);
      else if (Math.abs(x) <= 1 || Math.abs(y) <= 1) s.ground(x, y, TileId.plank);
      else s.ground(x, y, TileId.bogWater);
    }
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    s.object(Math.round(Math.cos(a) * 6), Math.round(Math.sin(a) * 6), TileId.pillar);
  }
  return s.out;
}

/** Монолит на вершине: каменная площадка, колонны по кругу. */
function monolith(site: Site, rng: Rng): SiteLayout {
  const s = arena(site, 'monolith');
  for (let y = -9; y <= 9; y++)
    for (let x = -9; x <= 9; x++) {
      const d = Math.hypot(x, y);
      if (d <= 9) s.ground(x, y, d <= 7 || rng.next() < 0.5 ? TileId.cobble : TileId.rockGround);
    }
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const x = Math.round(Math.cos(a) * 8);
    const y = Math.round(Math.sin(a) * 8);
    if (y > 6) continue;
    s.object(x, y, TileId.pillar);
  }
  // Сам Монолит: 2 тайла основания непроходимы, картинка — отдельный спрайт
  s.object(0, -6, TileId.monolithBase);
  s.object(-1, -6, TileId.monolithBase);
  s.out.monolith = s.at(0, -5);
  s.out.boss = { ...s.at(0, 0), id: ARENA_BOSS.monolith };
  return s.out;
}
