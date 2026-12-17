// Формы препятствий: маска пикселей тайла по его рисунку (без контура).
import { BLOCKING_TILES, drawTile, TILE } from '../art/tiles';
import type { Solid } from './collision';

const masks: Solid[] = [];

/** Маска строится один раз: занятые пиксели рисунка, кроме обводки. Полная маска — true. */
function build(id: number): Solid {
  const p = drawTile(id);
  const rows = new Uint16Array(TILE);
  let full = true;
  for (let y = 0; y < TILE; y++)
    for (let x = 0; x < TILE; x++) {
      const c = p.get(x, y);
      if (c !== null && c !== 'outline') rows[y] = (rows[y] as number) | (1 << x);
      else full = false;
    }
  return full ? true : rows;
}

for (const id of BLOCKING_TILES) masks[id] = build(id);

/** Форма препятствия в тайле: маска или true (целиком). */
export function shapeOf(id: number): Solid {
  return masks[id] ?? true;
}
