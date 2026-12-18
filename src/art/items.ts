import type { ItemShape } from '../data/types';
import type { PaletteKey } from './palette';
import { PixelCanvas } from './PixelCanvas';

/** Размер иконки предмета (на земле 1:1, в инвентаре целое увеличение). */
export const ICON_SIZE = 12;

/** Иконка предмета по форме и трём цветам из data/items.json. */
export function drawItemIcon(
  shape: ItemShape,
  colors: readonly [PaletteKey, PaletteKey, PaletteKey],
): PixelCanvas {
  const p = new PixelCanvas(ICON_SIZE, ICON_SIZE);
  const [a, b, c] = colors;
  switch (shape) {
    case 'dagger':
      p.line(5, 6, 9, 2, a);
      p.line(5, 7, 9, 3, b);
      p.line(3, 6, 6, 9, c);
      p.line(2, 10, 3, 9, c);
      break;
    case 'sword':
      p.line(4, 7, 10, 1, a);
      p.line(4, 8, 10, 2, b);
      p.line(2, 6, 5, 9, 'gold');
      p.line(1, 10, 3, 8, c);
      break;
    case 'axe':
      p.line(2, 10, 8, 4, c);
      p.rect(7, 1, 3, 5, a);
      p.rect(9, 2, 2, 3, b);
      break;
    case 'spear':
      p.line(1, 10, 8, 3, c);
      p.line(8, 3, 10, 1, a);
      p.set(9, 3, b);
      p.set(8, 2, b);
      break;
    case 'mace':
      p.line(2, 10, 6, 6, c);
      p.circle(7.5, 4.5, 2.5, a);
      p.set(8, 3, b);
      p.set(6, 6, b);
      p.set(10, 4, b);
      break;
    case 'bow':
      for (let y = 1; y <= 10; y++) {
        const x = Math.round(3 + 4 * Math.sin(((y - 1) / 9) * Math.PI));
        p.set(x, y, y % 3 === 0 ? b : a);
      }
      p.line(3, 1, 3, 10, c);
      break;
    case 'crossbow':
      p.rect(2, 5, 8, 2, a);
      p.rect(2, 6, 8, 1, b);
      p.line(7, 1, 7, 10, c);
      p.set(8, 1, c);
      p.set(8, 10, c);
      p.rect(1, 7, 2, 3, b);
      break;
    case 'staff':
      p.line(3, 11, 8, 3, a);
      p.line(4, 11, 9, 3, b);
      p.circle(9, 2, 1.6, c);
      p.set(9, 1, 'fireLight');
      break;
    case 'helmet':
      p.ellipse(5.5, 6, 4.5, 4.5, a);
      p.rect(1, 7, 10, 4, a);
      p.rect(1, 7, 10, 1, c);
      p.rect(3, 8, 6, 3, b);
      break;
    case 'chest':
      p.rect(2, 2, 8, 9, a);
      p.rect(0, 2, 2, 4, a);
      p.rect(10, 2, 2, 4, a);
      p.rect(4, 1, 4, 2, b);
      p.rect(2, 7, 8, 1, c);
      p.rect(9, 2, 1, 9, b);
      break;
    case 'boots':
      p.rect(1, 3, 3, 6, a);
      p.rect(1, 9, 5, 2, b);
      p.rect(7, 3, 3, 6, a);
      p.rect(7, 9, 5, 2, b);
      p.rect(1, 3, 3, 1, c);
      p.rect(7, 3, 3, 1, c);
      break;
    case 'shield':
      p.rect(2, 1, 8, 6, a);
      p.ellipse(6, 7, 4, 4, a);
      p.rect(2, 1, 8, 1, c);
      p.line(6, 2, 6, 10, b);
      p.line(3, 4, 9, 4, b);
      break;
    case 'potion':
      p.ellipse(6, 7.5, 3.5, 3.5, b);
      p.ellipse(6, 8, 2.5, 2.5, a);
      p.rect(5, 2, 3, 3, b);
      p.rect(5, 1, 3, 1, c);
      p.set(4, 7, 'white');
      break;
    case 'bread':
      p.ellipse(6, 6.5, 5, 3.5, a);
      p.line(3, 5, 4, 4, b);
      p.line(6, 5, 7, 4, b);
      p.line(9, 6, 10, 5, b);
      break;
    case 'meat':
      p.ellipse(4.5, 5.5, 3.5, 3.5, a);
      p.set(3, 4, 'fireLight');
      p.ellipse(5, 6.5, 2.5, 2, b);
      p.line(7, 8, 9, 10, c);
      p.rect(9, 9, 2, 2, c);
      break;
    case 'arrows':
      for (const o of [0, 3, 6]) {
        p.line(1 + o / 2, 10 - o / 3, 9, 2 + o / 2, a);
        p.set(10, 1 + o / 2, b);
        p.set(1 + o / 2, 10 - o / 3, c);
      }
      break;
    case 'key':
      p.circle(3.5, 3.5, 2.5, a);
      p.set(3, 3, b);
      p.line(5, 5, 10, 10, a);
      p.rect(8, 9, 1, 2, a);
      p.rect(10, 8, 1, 2, a);
      break;
    case 'letter':
      p.rect(1, 3, 10, 7, a);
      p.line(1, 3, 6, 7, b);
      p.line(10, 3, 6, 7, b);
      p.circle(6, 7, 1.5, c);
      break;
    case 'ring':
      p.circle(6, 7, 3.5, a);
      p.circle(6, 7, 2, 'outline');
      p.rect(5, 2, 3, 2, c);
      p.set(6, 2, b);
      break;
    case 'shard':
      p.line(6, 1, 9, 6, a);
      p.line(9, 6, 6, 11, a);
      p.line(6, 11, 3, 6, a);
      p.line(3, 6, 6, 1, a);
      p.rect(5, 4, 3, 5, a);
      p.rect(5, 4, 1, 3, b);
      p.set(7, 7, c);
      break;
    case 'log':
      p.rect(1, 4, 9, 5, a);
      p.rect(1, 7, 9, 1, b);
      p.ellipse(10, 6, 1.5, 2.5, c);
      p.set(10, 6, b);
      break;
    case 'lump':
      p.ellipse(6, 7, 5, 3.8, a);
      p.ellipse(7, 8, 3, 2, b);
      p.set(4, 5, c);
      p.set(7, 5, c);
      p.set(5, 8, c);
      break;
    case 'hide':
      p.rect(2, 2, 8, 8, a);
      p.rect(1, 1, 2, 2, a);
      p.rect(9, 1, 2, 2, a);
      p.rect(1, 9, 2, 2, a);
      p.rect(9, 9, 2, 2, a);
      p.rect(4, 4, 4, 4, b);
      p.set(5, 5, c);
      break;
    case 'herb':
      p.line(6, 11, 6, 4, b);
      p.ellipse(3.5, 6, 2.5, 1.5, a);
      p.ellipse(8.5, 5, 2.5, 1.5, a);
      p.ellipse(6, 3, 1.5, 1.5, c);
      break;
    case 'bone':
      p.line(3, 8, 8, 3, a);
      p.line(3, 9, 9, 3, a);
      p.circle(2.5, 9, 1.5, a);
      p.circle(9, 2.5, 1.5, a);
      p.set(4, 9, b);
      p.set(9, 4, b);
      break;
    case 'hammer':
      p.line(2, 11, 7, 6, c);
      p.line(3, 11, 7, 7, c);
      p.rect(5, 1, 6, 5, a);
      p.rect(5, 1, 6, 1, b);
      p.rect(9, 1, 2, 5, b);
      break;
    case 'pickaxe':
      p.line(2, 11, 8, 3, c);
      p.line(3, 1, 9, 2, a);
      p.line(9, 2, 11, 7, a);
      p.set(3, 2, b);
      p.set(11, 6, b);
      break;
    case 'scythe':
      p.line(2, 11, 7, 1, c);
      p.line(7, 1, 11, 3, a);
      p.line(11, 3, 10, 6, a);
      p.line(7, 2, 10, 4, b);
      break;
    case 'hat':
      p.line(6, 0, 3, 7, a);
      p.line(6, 0, 8, 7, a);
      p.rect(4, 3, 4, 5, a);
      p.rect(0, 8, 12, 2, a);
      p.rect(1, 9, 10, 1, b);
      p.rect(3, 7, 6, 1, c);
      break;
    case 'apple':
      p.circle(6, 7, 4, a);
      p.circle(4.5, 5.5, 1.2, 'white');
      p.ellipse(7, 9, 2, 1.5, b);
      p.line(6, 3, 7, 1, 'bark');
      p.rect(7, 1, 2, 1, c);
      break;
    case 'berries':
      for (const [x, y] of [
        [4, 6],
        [7, 5],
        [6, 8],
        [9, 8],
        [3, 9],
      ] as const) {
        p.circle(x, y, 1.6, a);
        p.set(x - 1, y - 1, b);
      }
      p.line(6, 4, 8, 1, c);
      p.rect(8, 1, 2, 1, c);
      break;
    case 'cheese':
      p.rect(1, 5, 10, 5, a);
      p.line(1, 5, 9, 2, a);
      p.rect(3, 3, 6, 2, a);
      p.rect(1, 9, 10, 1, b);
      p.set(4, 7, c);
      p.set(8, 6, c);
      p.set(6, 8, c);
      break;
    case 'mushroom':
      p.rect(5, 6, 2, 5, c);
      p.ellipse(6, 5, 5, 3, a);
      p.set(4, 4, b);
      p.set(8, 3, b);
      p.set(7, 5, b);
      break;
    case 'fish':
      p.ellipse(5, 6, 4, 2.5, a);
      p.rect(2, 7, 6, 1, b);
      p.line(9, 6, 11, 4, a);
      p.line(9, 6, 11, 8, a);
      p.set(3, 5, 'outline');
      p.set(6, 4, c);
      break;
    case 'pie':
      p.ellipse(6, 7, 5.5, 3.5, a);
      p.ellipse(6, 6, 4.5, 2.5, b);
      p.line(3, 6, 9, 6, a);
      p.set(5, 5, c);
      p.set(8, 7, c);
      break;
    case 'gem':
      p.rect(3, 4, 6, 4, a);
      p.line(4, 3, 7, 3, a);
      p.line(3, 4, 6, 10, a);
      p.line(8, 4, 6, 10, a);
      p.rect(5, 7, 2, 2, a);
      p.line(4, 4, 5, 7, b);
      p.set(4, 3, c);
      p.set(5, 4, c);
      break;
    case 'coin':
      p.circle(6, 6, 4, a);
      p.circle(6, 6, 2.5, b);
      p.rect(5, 4, 2, 4, a);
      p.set(4, 3, c);
      break;
    case 'idol':
      p.rect(3, 9, 6, 2, b);
      p.rect(4, 4, 4, 5, a);
      p.circle(6, 3, 2, a);
      p.set(5, 3, c);
      p.set(7, 3, c);
      p.rect(2, 5, 2, 1, a);
      p.rect(8, 5, 2, 1, a);
      break;
    case 'silk':
      p.rect(3, 2, 6, 2, c);
      p.rect(3, 9, 6, 2, c);
      p.rect(4, 4, 4, 5, a);
      p.line(4, 5, 7, 7, b);
      p.line(4, 7, 7, 5, b);
      break;
    case 'claw':
      p.line(3, 10, 7, 4, a);
      p.line(4, 10, 8, 4, a);
      p.line(7, 4, 8, 1, b);
      p.line(8, 4, 9, 2, a);
      p.rect(2, 9, 3, 2, c);
      break;
    case 'shell':
      p.ellipse(6, 7, 5, 4, a);
      p.rect(4, 10, 4, 1, b);
      p.line(6, 4, 6, 10, b);
      p.line(3, 5, 5, 10, b);
      p.line(9, 5, 7, 10, b);
      p.set(5, 4, c);
      break;
    case 'pearl':
      p.ellipse(6, 8, 4.5, 2.5, b);
      p.circle(6, 6, 2.5, a);
      p.set(5, 5, c);
      break;
  }
  p.outline();
  return p;
}

/** Монетка для выпавшего золота. */
export function drawCoin(): PixelCanvas {
  const p = new PixelCanvas(8, 8);
  p.circle(3.5, 3.5, 2.6, 'gold');
  p.rect(3, 2, 1, 3, 'goldDark');
  p.set(2, 2, 'fireLight');
  p.outline();
  return p;
}
