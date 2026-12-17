import { PixelCanvas } from './PixelCanvas';

/** Тень под персонажем. */
export function drawShadow(): PixelCanvas {
  const p = new PixelCanvas(12, 4);
  p.rect(2, 0, 8, 4, 'shadow');
  p.rect(0, 1, 12, 2, 'shadow');
  return p;
}

/** Взмах: дуга вправо, 3 кадра (нарастание, полная дуга, затухание). */
export function drawSlash(frame: number): PixelCanvas {
  const p = new PixelCanvas(16, 16);
  const from = [-70, -70, 10][frame] ?? -70;
  const to = [-10, 70, 70][frame] ?? 70;
  for (let a = from; a <= to; a += 4) {
    const rad = (a * Math.PI) / 180;
    for (let r = 5; r <= 7; r++) {
      const x = Math.round(4 + Math.cos(rad) * r);
      const y = Math.round(8 + Math.sin(rad) * r);
      p.set(x, y, r === 7 ? 'slash' : 'white');
    }
  }
  return p;
}

/** Облачко пыли, 3 кадра. */
export function drawDust(frame: number): PixelCanvas {
  const p = new PixelCanvas(8, 8);
  const r = [1.5, 2.5, 3][frame] ?? 2;
  p.circle(3.5, 3.5, r, 'dust');
  if (frame === 2) p.circle(3.5, 3.5, 1.5, null);
  return p;
}
