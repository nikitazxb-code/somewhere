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

/** Облачко исчезновения моба, 4 кадра (без крови). */
export function drawPuff(frame: number): PixelCanvas {
  const p = new PixelCanvas(16, 16);
  const r = [3, 5, 6, 6.5][frame] ?? 5;
  p.circle(8, 9, r, 'puff');
  p.circle(5, 7, r * 0.6, 'puff');
  p.circle(11, 7, r * 0.55, 'puff');
  if (frame >= 2) p.circle(8, 9, r - (frame === 2 ? 3 : 1.5), null);
  if (frame < 2) p.outline('dust');
  return p;
}

/** Стрела, смотрит вправо. */
export function drawArrow(): PixelCanvas {
  const p = new PixelCanvas(9, 3);
  p.rect(1, 1, 6, 1, 'bark');
  p.set(7, 1, 'metal');
  p.set(8, 1, 'metalDark');
  p.set(7, 0, 'metalDark');
  p.set(7, 2, 'metalDark');
  p.set(0, 0, 'white');
  p.set(0, 2, 'white');
  return p;
}

/** Огненный шар, 2 кадра. */
export function drawFireball(frame: number): PixelCanvas {
  const p = new PixelCanvas(8, 8);
  p.circle(3.5, 3.5, frame ? 3 : 2.6, 'fire');
  p.circle(3.5, 3.5, frame ? 1.6 : 1.9, 'fireLight');
  p.set(frame ? 1 : 6, frame ? 2 : 5, 'ember');
  return p;
}

/** Ядовитый плевок. */
export function drawSpit(): PixelCanvas {
  const p = new PixelCanvas(6, 6);
  p.circle(2.5, 2.5, 2, 'toad');
  p.set(2, 2, 'slimeLight');
  p.outline('toadDark');
  return p;
}

/** Ледяной осколок посоха. */
export function drawFrost(): PixelCanvas {
  const p = new PixelCanvas(8, 8);
  p.line(1, 3, 6, 3, 'crystal');
  p.line(1, 4, 6, 4, 'ice');
  p.set(7, 3, 'white');
  p.set(7, 4, 'white');
  p.set(3, 2, 'crystalDark');
  p.set(3, 5, 'crystalDark');
  p.outline('crystalDark');
  return p;
}

/** Число кадров живности. */
export const CRITTER_FRAMES = 8;

/**
 * Живность 7×6: бабочка (0 — крылья раскрыты, 1 — сложены; белая, красится оттенком), светлячок (2),
 * круги на воде (3 — малый, 4 — большой), лист (5; белый, красится), птица (6 — крылья вверх, 7 — вниз).
 */
export function drawCritter(frame: number): PixelCanvas {
  const p = new PixelCanvas(7, 6);
  if (frame === 3) {
    p.rect(2, 2, 3, 1, 'waterLight');
    p.rect(2, 4, 3, 1, 'waterLight');
    p.set(1, 3, 'waterLight');
    p.set(5, 3, 'waterLight');
    return p;
  }
  if (frame === 4) {
    p.rect(1, 1, 5, 1, 'waterLight');
    p.rect(1, 5, 5, 1, 'waterLight');
    p.rect(0, 2, 1, 3, 'waterLight');
    p.rect(6, 2, 1, 3, 'waterLight');
    return p;
  }
  if (frame === 5) {
    p.rect(2, 2, 3, 2, 'white');
    p.set(1, 3, 'white');
    p.set(5, 2, 'white');
    return p;
  }
  if (frame === 6 || frame === 7) {
    const up = frame === 6;
    p.rect(3, 3, 1, 2, 'outline');
    p.rect(1, up ? 1 : 4, 2, 1, 'outline');
    p.rect(4, up ? 1 : 4, 2, 1, 'outline');
    p.set(0, up ? 0 : 5, 'outline');
    p.set(6, up ? 0 : 5, 'outline');
    p.set(2, 3, 'outline');
    p.set(4, 3, 'outline');
    return p;
  }
  if (frame === 2) {
    p.rect(2, 2, 3, 2, 'fireLight');
    p.set(3, 1, 'fireLight');
    p.set(3, 4, 'fireLight');
    p.set(3, 2, 'white');
    return p;
  }
  if (frame === 0) {
    p.rect(0, 0, 3, 3, 'white');
    p.rect(4, 0, 3, 3, 'white');
    p.rect(1, 3, 2, 2, 'white');
    p.rect(4, 3, 2, 2, 'white');
  } else {
    p.rect(1, 1, 2, 3, 'white');
    p.rect(4, 1, 2, 3, 'white');
  }
  p.rect(3, 0, 1, 6, 'outline');
  return p;
}

/** Клад: крестик на земле (0) и разрытая яма (1). */
export function drawDig(dug: boolean): PixelCanvas {
  const p = new PixelCanvas(16, 16);
  if (dug) {
    p.ellipse(8, 11, 5.5, 3, 'dirtDark');
    p.ellipse(8, 11.5, 3.5, 1.8, 'outline');
    p.rect(2, 8, 3, 2, 'dirt');
    p.rect(12, 9, 2, 2, 'dirt');
    return p;
  }
  p.ellipse(8, 11, 5, 2.5, 'dirt');
  p.line(5, 8, 11, 14, 'flowerRed');
  p.line(5, 9, 10, 14, 'flowerRed');
  p.line(11, 8, 5, 14, 'flowerRed');
  p.line(11, 9, 6, 14, 'flowerRed');
  return p;
}

/** Костёр, 3 кадра пламени. */
export function drawCampfire(frame: number): PixelCanvas {
  const p = new PixelCanvas(16, 16);
  // Камни по кругу
  for (const [x, y] of [
    [2, 12],
    [4, 14],
    [8, 15],
    [12, 14],
    [13, 12],
    [3, 10],
    [12, 10],
  ] as const)
    p.rect(x, y - 1, 2, 2, 'stone');
  p.line(4, 13, 11, 10, 'bark');
  p.line(4, 10, 11, 13, 'barkDark');
  // Пламя
  const sway = [0, 1, -1][frame] ?? 0;
  p.ellipse(8, 9, 3, 3.5, 'fire');
  p.ellipse(8 + sway, 6, 2, 3, 'fire');
  p.set(8 - sway, 2, 'fire');
  p.ellipse(8, 9, 1.5, 2, 'fireLight');
  p.set(8 + sway, 6, 'fireLight');
  p.set(6 - sway, 4, 'ember');
  p.outline();
  return p;
}

/** Сундук: кадр 0 закрыт, 1 открыт. */
export function drawChest(open: boolean): PixelCanvas {
  const p = new PixelCanvas(16, 16);
  p.rect(2, 7, 12, 8, 'wood');
  p.rect(2, 7, 12, 1, 'woodLight');
  p.rect(2, 14, 12, 1, 'woodDark');
  p.rect(2, 10, 12, 1, 'goldDark');
  if (open) {
    // Крышка откинута назад, внутри блестит
    p.rect(2, 3, 12, 4, 'woodDark');
    p.rect(3, 7, 10, 2, 'outline');
    p.rect(5, 7, 2, 1, 'gold');
    p.rect(9, 8, 2, 1, 'gold');
  } else {
    p.rect(2, 5, 12, 3, 'wood');
    p.rect(2, 5, 12, 1, 'woodLight');
    p.rect(7, 9, 2, 3, 'gold');
  }
  p.outline();
  return p;
}

/** Монолит: тёмный обелиск со светящимися трещинами. Кадр 1 — разбит. */
export function drawMonolith(broken: boolean): PixelCanvas {
  const p = new PixelCanvas(24, 56);
  if (broken) {
    // Обломки у основания, свет ушёл
    p.rect(3, 40, 18, 15, 'nullDark');
    p.rect(3, 40, 18, 1, 'nullMid');
    p.rect(5, 30, 7, 10, 'nullDark');
    p.rect(13, 34, 6, 6, 'nullDark');
    p.rect(6, 31, 2, 9, 'nullMid');
    p.set(9, 45, 'stone');
    p.set(15, 48, 'stone');
  } else {
    p.rect(4, 6, 16, 49, 'nullDark');
    p.rect(6, 2, 12, 5, 'nullDark');
    p.rect(9, 0, 6, 3, 'nullDark');
    p.rect(4, 6, 3, 49, 'nullMid');
    p.rect(9, 0, 2, 3, 'nullMid');
    // Трещины-руны
    p.line(12, 10, 15, 18, 'nullGlow');
    p.line(15, 18, 11, 26, 'nullGlow');
    p.line(11, 26, 14, 34, 'nullGlow');
    p.rect(10, 40, 5, 2, 'nullGlow');
    p.set(12, 46, 'white');
    p.set(13, 14, 'white');
  }
  p.outline();
  return p;
}
