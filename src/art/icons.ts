import { PixelCanvas } from './PixelCanvas';

export type IconName = 'attack' | 'action' | 'dodge';
export const ICON_NAMES: readonly IconName[] = ['attack', 'action', 'dodge'];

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
  }
  p.outline();
  return p;
}
