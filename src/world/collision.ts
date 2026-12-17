// Движение прямоугольника по тайловой сетке со скольжением вдоль стен.

export interface Box {
  /** Центр по X и нижняя граница (ноги) в пикселях мира. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export type BlockedFn = (tx: number, ty: number) => boolean;

const EPS = 0.001;
const MAX_STEP = 4;

function overlaps(x: number, y: number, w: number, h: number, tile: number, blocked: BlockedFn): boolean {
  const x0 = Math.floor((x - w / 2) / tile);
  const x1 = Math.floor((x + w / 2 - EPS) / tile);
  const y0 = Math.floor((y - h) / tile);
  const y1 = Math.floor((y - EPS) / tile);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (blocked(tx, ty)) return true;
  return false;
}

/**
 * Сдвиг на (dx, dy) с проверкой по осям отдельно, шагами не больше MAX_STEP,
 * чтобы быстрый рывок не проскакивал сквозь тайл. Возвращает новую позицию.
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
  for (let i = 0; i < steps; i++) {
    if (sx !== 0 && !overlaps(x + sx, y, box.w, box.h, tile, blocked)) x += sx;
    if (sy !== 0 && !overlaps(x, y + sy, box.w, box.h, tile, blocked)) y += sy;
  }
  return { x, y };
}

/** Стоит ли прямоугольник в занятом тайле (например, после телепорта). */
export function boxBlocked(box: Box, tile: number, blocked: BlockedFn): boolean {
  return overlaps(box.x, box.y, box.w, box.h, tile, blocked);
}
