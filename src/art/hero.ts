import { PixelCanvas } from './PixelCanvas';

export type HeroDir = 'down' | 'up' | 'side';
export const HERO_SIZE = 16;
export const HERO_FRAMES = 4;

// Смещение шага по кадрам: 0, вперёд, 0, назад
const STEP = [0, 1, 0, -1] as const;

/** Кадр героя 16×16. side смотрит вправо, влево получается отражением. */
export function drawHero(dir: HeroDir, frame: number): PixelCanvas {
  const p = new PixelCanvas(HERO_SIZE, HERO_SIZE);
  const step = STEP[frame % HERO_FRAMES] ?? 0;
  const y0 = 1;

  if (dir === 'side') {
    // Ноги: передняя и задняя расходятся по горизонтали
    p.rect(7 - step, y0 + 11, 2, 2, 'pants');
    p.rect(7 - step, y0 + 13, 2, 1, 'boots');
    p.rect(7 + step, y0 + 11, 2, 2, 'pants');
    p.rect(7 + step, y0 + 13, 2, 1, 'boots');
    // Корпус
    p.rect(6, y0 + 6, 4, 5, 'tunic');
    p.rect(6, y0 + 6, 1, 5, 'tunicShade');
    // Голова
    p.rect(5, y0, 6, 6, 'skin');
    p.rect(5, y0, 6, 2, 'hair');
    p.rect(5, y0 + 2, 2, 3, 'hair');
    p.set(9, y0 + 3, 'eye');
    p.set(10, y0 + 5, 'skinShade');
    // Рука машет против шага
    p.rect(8 + step, y0 + 7, 1, 3, 'tunicShade');
    p.set(8 + step, y0 + 10, 'skin');
  } else {
    const up = dir === 'up';
    // Ноги: шаг поднимает одну ногу
    const leftLift = step > 0 ? 1 : 0;
    const rightLift = step < 0 ? 1 : 0;
    p.rect(5, y0 + 11, 2, 2 - leftLift, 'pants');
    p.rect(5, y0 + 13 - leftLift, 2, 1, 'boots');
    p.rect(9, y0 + 11, 2, 2 - rightLift, 'pants');
    p.rect(9, y0 + 13 - rightLift, 2, 1, 'boots');
    // Корпус
    p.rect(5, y0 + 6, 6, 5, 'tunic');
    p.rect(10, y0 + 6, 1, 5, 'tunicShade');
    // Руки
    p.rect(4, y0 + 6 + rightLift, 1, 3, 'tunicShade');
    p.set(4, y0 + 9 + rightLift, 'skin');
    p.rect(11, y0 + 6 + leftLift, 1, 3, 'tunicShade');
    p.set(11, y0 + 9 + leftLift, 'skin');
    // Голова
    p.rect(5, y0, 6, 6, up ? 'hair' : 'skin');
    if (!up) {
      p.rect(5, y0, 6, 2, 'hair');
      p.set(5, y0 + 2, 'hair');
      p.set(10, y0 + 2, 'hair');
      p.set(6, y0 + 3, 'eye');
      p.set(9, y0 + 3, 'eye');
      p.rect(5, y0 + 5, 6, 1, 'skinShade');
    }
  }
  p.outline();
  return p;
}
