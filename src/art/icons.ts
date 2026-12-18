import { PixelCanvas } from './PixelCanvas';

export type IconName =
  | 'attack'
  | 'action'
  | 'dodge'
  | 'bag'
  | 'star'
  | 'close'
  | 'scroll'
  | 'pause'
  | 'heart'
  | 'shield'
  | 'speed'
  | 'all';
export const ICON_NAMES: readonly IconName[] = [
  'attack',
  'action',
  'dodge',
  'bag',
  'star',
  'close',
  'scroll',
  'pause',
  'heart',
  'shield',
  'speed',
  'all',
];

/** Иконки кнопок 16×16, без текста. */
export function drawIcon(name: IconName): PixelCanvas {
  const p = new PixelCanvas(16, 16);
  switch (name) {
    case 'attack':
      // Меч по диагонали
      for (let i = 0; i < 9; i++) {
        p.set(4 + i, 11 - i, 'white');
        p.set(5 + i, 11 - i, 'stoneLight');
      }
      p.rect(2, 10, 5, 1, 'uiAccent');
      p.rect(4, 8, 1, 5, 'uiAccent');
      p.rect(2, 12, 2, 2, 'bark');
      break;
    case 'action':
      // Ладонь
      p.rect(5, 7, 7, 6, 'skin');
      p.rect(5, 3, 1, 5, 'skin');
      p.rect(7, 2, 1, 6, 'skin');
      p.rect(9, 3, 1, 5, 'skin');
      p.rect(11, 5, 1, 3, 'skin');
      p.rect(3, 8, 2, 1, 'skin');
      p.rect(4, 9, 1, 1, 'skin');
      p.rect(6, 12, 6, 1, 'skinShade');
      break;
    case 'dodge':
      // Две стрелки «рывок»
      for (const ox of [2, 7]) {
        for (let i = 0; i < 4; i++) {
          p.set(ox + i, 4 + i, 'white');
          p.set(ox + i, 11 - i, 'white');
          p.set(ox + i + 1, 4 + i, 'white');
          p.set(ox + i + 1, 11 - i, 'white');
        }
      }
      break;
    case 'bag':
      // Заплечный мешок с завязкой
      p.ellipse(8, 10, 5, 4, 'leather');
      p.rect(4, 10, 9, 3, 'leather');
      p.rect(4, 12, 9, 1, 'leatherDark');
      p.rect(6, 4, 5, 3, 'leather');
      p.rect(6, 6, 5, 1, 'leatherDark');
      p.rect(7, 3, 3, 1, 'leatherDark');
      p.rect(5, 9, 2, 2, 'uiAccent');
      break;
    case 'star':
      // Звезда нового уровня
      p.rect(7, 1, 2, 4, 'gold');
      p.rect(2, 5, 12, 2, 'gold');
      p.rect(4, 7, 8, 2, 'gold');
      p.rect(5, 9, 6, 2, 'gold');
      p.rect(4, 11, 3, 2, 'gold');
      p.rect(9, 11, 3, 2, 'gold');
      p.rect(3, 13, 2, 1, 'gold');
      p.rect(11, 13, 2, 1, 'gold');
      p.rect(7, 5, 2, 4, 'fireLight');
      break;
    case 'scroll':
      // Свиток журнала поручений
      p.rect(3, 3, 10, 10, 'plaster');
      p.rect(2, 2, 12, 2, 'woodLight');
      p.rect(2, 12, 12, 2, 'woodLight');
      for (const y of [6, 8, 10]) p.rect(5, y, 6, 1, 'woodDark');
      p.rect(10, 4, 2, 2, 'uiDanger');
      break;
    case 'pause':
      // Пауза: две полосы
      p.rect(4, 3, 3, 10, 'white');
      p.rect(9, 3, 3, 10, 'white');
      break;
    case 'heart':
      // Сердце здоровья
      p.rect(3, 4, 4, 5, 'hpBar');
      p.rect(9, 4, 4, 5, 'hpBar');
      p.rect(2, 5, 12, 4, 'hpBar');
      p.rect(3, 9, 10, 2, 'hpBar');
      p.rect(5, 11, 6, 1, 'hpBar');
      p.rect(6, 12, 4, 1, 'hpBar');
      p.rect(7, 13, 2, 1, 'hpBar');
      p.rect(4, 5, 2, 2, 'white');
      break;
    case 'shield':
      // Щит защиты
      p.rect(3, 2, 10, 7, 'metal');
      p.rect(4, 9, 8, 2, 'metal');
      p.rect(5, 11, 6, 1, 'metal');
      p.rect(6, 12, 4, 1, 'metal');
      p.rect(7, 13, 2, 1, 'metal');
      p.rect(7, 3, 2, 9, 'uiAccent');
      p.rect(4, 5, 8, 2, 'uiAccent');
      p.rect(3, 2, 1, 7, 'steel');
      break;
    case 'speed':
      // Песочные часы: скорость удара
      p.rect(3, 2, 10, 2, 'woodLight');
      p.rect(3, 12, 10, 2, 'woodLight');
      p.rect(4, 4, 8, 2, 'glass');
      p.rect(5, 6, 6, 1, 'glass');
      p.rect(7, 7, 2, 2, 'sand');
      p.rect(5, 9, 6, 1, 'glass');
      p.rect(4, 10, 8, 2, 'sand');
      p.rect(5, 4, 6, 1, 'sand');
      break;
    case 'all':
      // Четыре клетки: «всё»
      for (const [x, y] of [
        [3, 3],
        [9, 3],
        [3, 9],
        [9, 9],
      ] as const)
        p.rect(x, y, 4, 4, 'uiText');
      break;
    case 'close':
      // Крестик
      for (let i = 0; i < 9; i++) {
        p.rect(3 + i, 3 + i, 2, 2, 'white');
        p.rect(11 - i, 3 + i, 2, 2, 'white');
      }
      break;
  }
  p.outline();
  return p;
}
