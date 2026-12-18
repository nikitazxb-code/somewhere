// Движение прямоугольника по тайловой сетке со скольжением вдоль стен.
// Тайл бывает занят целиком или по маске пикселей (форма камня, дерева, бочки).

export interface Box {
  /** Центр по X и нижняя граница (ноги) в пикселях мира. */
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Занятость тайла: false — свободен, true — целиком, маска — по строкам
 * (бит x строки y — занятый пиксель тайла).
 */
export type Solid = boolean | Uint16Array;
export type BlockedFn = (tx: number, ty: number) => Solid;

const EPS = 0.001;
const MAX_STEP = 4;

/** Пересекает ли прямоугольник [x0,x1)×[y0,y1) (пиксели тайла) занятые пиксели маски. */
function maskHit(mask: Uint16Array, x0: number, x1: number, y0: number, y1: number, tile: number): boolean {
  const scale = 16 / tile;
  const i0 = Math.max(0, Math.floor(x0 * scale));
  const i1 = Math.min(15, Math.ceil(x1 * scale) - 1);
  const j0 = Math.max(0, Math.floor(y0 * scale));
  const j1 = Math.min(15, Math.ceil(y1 * scale) - 1);
  if (i1 < i0 || j1 < j0) return false;
  const bits = ((1 << (i1 + 1)) - 1) & ~((1 << i0) - 1);
  for (let j = j0; j <= j1; j++) if (((mask[j] as number) & bits) !== 0) return true;
  return false;
}

function overlaps(x: number, y: number, w: number, h: number, tile: number, blocked: BlockedFn): boolean {
  const bx0 = x - w / 2;
  const bx1 = x + w / 2 - EPS;
  const by0 = y - h;
  const by1 = y - EPS;
  const x0 = Math.floor(bx0 / tile);
  const x1 = Math.floor(bx1 / tile);
  const y0 = Math.floor(by0 / tile);
  const y1 = Math.floor(by1 / tile);
  for (let ty = y0; ty <= y1; ty++)
    for (let tx = x0; tx <= x1; tx++) {
      const s = blocked(tx, ty);
      if (s === false) continue;
      if (s === true) return true;
      const ox = tx * tile;
      const oy = ty * tile;
      if (maskHit(s, bx0 - ox, bx1 + EPS - ox, by0 - oy, by1 + EPS - oy, tile)) return true;
    }
  return false;
}

/**
 * Сдвиг на (dx, dy) с проверкой по осям отдельно, шагами не больше MAX_STEP,
 * чтобы быстрый рывок не проскакивал сквозь тайл. Упёршись в угол маски,
 * пробует соскользнуть на пиксель вбок (обход округлых камней).
 */
export function moveBox(
  box: Box,
  dx: number,
  dy: number,
  tile: number,
  blocked: BlockedFn,
): { x: number; y: number } {
  let { x, y } = box;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / MAX_STEP));
  const sx = dx / steps;
  const sy = dy / steps;
  const free = (px: number, py: number) => !overlaps(px, py, box.w, box.h, tile, blocked);
  for (let i = 0; i < steps; i++) {
    const movedX = sx !== 0 && free(x + sx, y);
    if (movedX) x += sx;
    const movedY = sy !== 0 && free(x, y + sy);
    if (movedY) y += sy;
    // Движение по одной оси уперлось: соскальзываем по другой (округлые края)
    if (sx !== 0 && !movedX && sy === 0) {
      const n = Math.abs(sx);
      if (free(x + sx, y - n * 2) && free(x, y - n)) y -= n;
      else if (free(x + sx, y + n * 2) && free(x, y + n)) y += n;
    } else if (sy !== 0 && !movedY && sx === 0) {
      const n = Math.abs(sy);
      if (free(x - n * 2, y + sy) && free(x - n, y)) x -= n;
      else if (free(x + n * 2, y + sy) && free(x + n, y)) x += n;
    }
  }
  return { x, y };
}

/** Стоит ли прямоугольник в занятом месте (например, после телепорта). */
export function boxBlocked(box: Box, tile: number, blocked: BlockedFn): boolean {
  return overlaps(box.x, box.y, box.w, box.h, tile, blocked);
}

/**
 * Ближайшее свободное место для прямоугольника: обход колец с шагом step
 * (сначала мелко, чтобы не прыгать далеко). null — в радиусе maxR места нет.
 */
export function findFreeSpot(
  box: Box,
  tile: number,
  blocked: BlockedFn,
  maxR: number,
  step = 2,
): { x: number; y: number } | null {
  if (!overlaps(box.x, box.y, box.w, box.h, tile, blocked)) return { x: box.x, y: box.y };
  for (let r = step; r <= maxR; r += step) {
    const n = Math.max(8, Math.ceil((2 * Math.PI * r) / step));
    for (let a = 0; a < n; a++) {
      const ang = (a / n) * Math.PI * 2;
      const px = Math.round(box.x + Math.cos(ang) * r);
      const py = Math.round(box.y + Math.sin(ang) * r);
      if (!overlaps(px, py, box.w, box.h, tile, blocked)) return { x: px, y: py };
    }
  }
  return null;
}
