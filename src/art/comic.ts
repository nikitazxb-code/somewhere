// Рисунки панелей комикса-пролога: тушь, бумага, скринтон, линии концентрации.
// Рисуется в локальных координатах панели (0..w, 0..h). Случайность — только хэш, без Math.random.
import type Phaser from 'phaser';
import { PALETTE } from './palette';
import type { PanelId } from '../ui/comicLayout';

type G = Phaser.GameObjects.Graphics;

/** Детерминированный «шум» 0..1 по номеру. */
function hash(i: number): number {
  let x = (i * 0x9e3779b1) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 0xffffffff;
}

/** Единица рисунка: крупный «пиксель» под размер панели. */
export function comicUnit(w: number, h: number): number {
  return Math.max(2, Math.floor(Math.min(w, h) / 64));
}

/** Скринтон: сетка точек, радиус задаёт функция 0..1 (доля от шага). */
function halftone(
  g: G,
  w: number,
  h: number,
  step: number,
  color: number,
  k: (x: number, y: number) => number,
): void {
  g.fillStyle(color, 1);
  for (let y = 0, row = 0; y < h + step; y += step, row++)
    for (let x = row % 2 ? step / 2 : 0; x < w + step; x += step) {
      const r = k(x, y) * step * 0.62;
      if (r >= 0.6) g.fillCircle(x, y, r);
    }
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

/** Прямоугольник с контуром тушью. */
function box(g: G, x: number, y: number, w: number, h: number, fill: number, line: number): void {
  g.fillStyle(fill, 1).fillRect(x, y, w, h);
  g.lineStyle(line, PALETTE.ink, 1).strokeRect(x, y, w, h);
}

/** Ночная комната: тёмный скринтон, окно с луной, герой спиной у светящегося монитора. */
function drawRoom(g: G, w: number, h: number): void {
  const p = comicUnit(w, h);
  g.fillStyle(PALETTE.paper, 1).fillRect(0, 0, w, h);
  const mx = w * 0.6;
  const my = h * 0.42;
  const far = Math.hypot(w, h) * 0.55;
  // Темнее к краям, светлее у монитора
  halftone(g, w, h, p * 3, PALETTE.ink, (x, y) => clamp01(Math.hypot(x - mx, y - my) / far + 0.25));
  // Окно с полумесяцем
  const win = { x: w * 0.07, y: h * 0.1, w: w * 0.18, h: h * 0.34 };
  box(g, win.x, win.y, win.w, win.h, PALETTE.ink, p);
  g.fillStyle(PALETTE.paper, 1).fillCircle(win.x + win.w * 0.62, win.y + win.h * 0.32, p * 4);
  g.fillStyle(PALETTE.ink, 1).fillCircle(win.x + win.w * 0.62 - p * 1.8, win.y + win.h * 0.32 - p, p * 3.6);
  g.fillStyle(PALETTE.paper, 1);
  for (const [sx, sy] of [
    [0.2, 0.7],
    [0.3, 0.2],
    [0.8, 0.8],
  ] as const)
    g.fillRect(win.x + win.w * sx, win.y + win.h * sy, p, p);
  g.lineStyle(p, PALETTE.ink, 1).lineBetween(win.x + win.w / 2, win.y, win.x + win.w / 2, win.y + win.h);
  // Пол и стол
  g.fillStyle(PALETTE.ink, 1).fillRect(0, h * 0.8, w, p);
  const deskY = h * 0.6;
  g.fillRect(w * 0.32, deskY, w * 0.58, p * 2);
  g.fillRect(w * 0.35, deskY, p * 2, h * 0.8 - deskY);
  g.fillRect(w * 0.86, deskY, p * 2, h * 0.8 - deskY);
  // Монитор светится: бумажный экран и лучи
  const mw = Math.min(w * 0.22, h * 0.42);
  const mh = mw * 0.62;
  const sx0 = mx - mw / 2;
  const sy0 = deskY - p * 4 - mh;
  g.lineStyle(Math.max(1, p / 2), PALETTE.ink, 1);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const r0 = mw * 0.62;
    const r1 = r0 + p * (4 + hash(i) * 6);
    g.lineBetween(
      mx + Math.cos(a) * r0,
      my + Math.sin(a) * r0 * 0.7,
      mx + Math.cos(a) * r1,
      my + Math.sin(a) * r1 * 0.7,
    );
  }
  box(g, sx0, sy0, mw, mh, PALETTE.paper, p);
  g.fillStyle(PALETTE.monitor, 0.35).fillRect(sx0 + p, sy0 + p, mw - p * 2, mh - p * 2);
  g.fillStyle(PALETTE.ink, 1).fillRect(mx - p, sy0 + mh, p * 2, p * 4);
  // Герой спиной: стул, плечи, голова
  const hx = w * 0.42;
  g.fillStyle(PALETTE.ink, 1);
  g.fillRect(hx - p * 7, deskY - p * 2, p * 2, h * 0.8 - deskY + p * 2);
  g.fillRoundedRect(hx - p * 8, deskY - p * 14, p * 16, p * 15, p * 4);
  g.fillCircle(hx, deskY - p * 17, p * 5);
  // Блик монитора на волосах
  g.fillStyle(PALETTE.paper, 1).fillRect(hx + p * 2, deskY - p * 20, p * 2, p);
}

/** Крупно экран: пиксельный замок, звёзды и строка уровня. */
function drawScreen(g: G, w: number, h: number): void {
  const p = comicUnit(w, h);
  g.fillStyle(PALETTE.paper, 1).fillRect(0, 0, w, h);
  halftone(g, w, h, p * 3, PALETTE.tone, (x, y) => clamp01(0.25 + (y / h) * 0.35 + (x / w) * 0.1));
  const fx = w * 0.08;
  const fy = h * 0.1;
  const fw = w * 0.84;
  const fh = h * 0.68;
  box(g, fx, fy, fw, fh, PALETTE.ink, p * 2);
  const s = { x: fx + p * 3, y: fy + p * 3, w: fw - p * 6, h: fh - p * 6 };
  g.fillStyle(PALETTE.nullDark, 1).fillRect(s.x, s.y, s.w, s.h);
  g.fillStyle(PALETTE.paper, 1);
  for (let i = 0; i < 12; i++) g.fillRect(s.x + hash(i) * s.w, s.y + hash(i + 50) * s.h * 0.5, p, p);
  // Холмы и замок
  const base = s.y + s.h * 0.78;
  g.fillStyle(PALETTE.grassDark, 1).fillRect(s.x, base, s.w, s.y + s.h - base);
  g.fillStyle(PALETTE.monitor, 1);
  const cw = s.w * 0.3;
  const cx = s.x + s.w * 0.55;
  g.fillRect(cx, base - s.h * 0.3, cw, s.h * 0.3);
  for (let i = 0; i < 4; i++) g.fillRect(cx + (i * cw) / 3.5, base - s.h * 0.36, cw / 7, s.h * 0.06);
  g.fillRect(cx - cw * 0.2, base - s.h * 0.45, cw * 0.25, s.h * 0.45);
  g.fillStyle(PALETTE.nullDark, 1).fillRect(cx + cw * 0.4, base - s.h * 0.14, cw * 0.18, s.h * 0.14);
  // Маленький герой у замка
  g.fillStyle(PALETTE.mapPlayer, 1).fillRect(s.x + s.w * 0.25, base - p * 4, p * 2, p * 4);
  // Подставка и клавиатура
  g.fillStyle(PALETTE.ink, 1).fillRect(w / 2 - p * 4, fy + fh, p * 8, p * 3);
  box(g, w * 0.18, h * 0.86, w * 0.5, h * 0.08, PALETTE.paper, p);
  g.fillStyle(PALETTE.ink, 1);
  for (let i = 1; i < 8; i++)
    g.fillRect(w * 0.18 + (w * 0.5 * i) / 8, h * 0.86 + p, Math.max(1, p / 2), h * 0.08 - p * 2);
}

/** Голова на столе: глаза закрыты. */
function drawSleep(g: G, w: number, h: number): void {
  const p = comicUnit(w, h);
  g.fillStyle(PALETTE.paper, 1).fillRect(0, 0, w, h);
  halftone(g, w, h, p * 3, PALETTE.tone, (_x, y) => clamp01(0.55 - (y / h) * 0.5));
  // Стол
  const desk = h * 0.66;
  g.fillStyle(PALETTE.toneLight, 1).fillRect(0, desk, w, h - desk);
  g.fillStyle(PALETTE.ink, 1).fillRect(0, desk, w, p);
  // Рука-подушка
  g.fillStyle(PALETTE.paper, 1).fillRoundedRect(w * 0.12, desk - p * 7, w * 0.62, p * 8, p * 3);
  g.lineStyle(p, PALETTE.ink, 1).strokeRoundedRect(w * 0.12, desk - p * 7, w * 0.62, p * 8, p * 3);
  // Лицо и волосы
  const cx = w * 0.46;
  const cy = desk - p * 14;
  g.fillStyle(PALETTE.paper, 1).fillEllipse(cx, cy, p * 22, p * 16);
  g.lineStyle(p, PALETTE.ink, 1).strokeEllipse(cx, cy, p * 22, p * 16);
  g.fillStyle(PALETTE.ink, 1);
  g.fillEllipse(cx + p * 4, cy - p * 6, p * 24, p * 10);
  for (let i = 0; i < 5; i++)
    g.fillTriangle(
      cx - p * 8 + i * p * 4,
      cy - p * 3,
      cx - p * 6 + i * p * 4,
      cy - p * 3,
      cx - p * 7 + i * p * 4,
      cy + p * (1 + (i % 2) * 2),
    );
  // Закрытый глаз — дуга, рот — штрих
  g.lineStyle(p, PALETTE.ink, 1);
  g.beginPath();
  g.arc(cx - p * 3, cy + p * 2, p * 3, 0.15 * Math.PI, 0.85 * Math.PI);
  g.strokePath();
  g.lineBetween(cx - p * 7, cy + p * 6, cx - p * 4, cy + p * 6);
  // Капелька слюны (мультяшно)
  g.fillStyle(PALETTE.monitor, 1).fillCircle(cx - p * 8, cy + p * 8, p * 1.2);
}

/**
 * Вихрь: линии концентрации к экрану, разлетающиеся цветные пиксели.
 * t — время в секундах, панель анимирована.
 */
function drawVortex(g: G, w: number, h: number, t: number): void {
  const p = comicUnit(w, h);
  g.fillStyle(PALETTE.paper, 1).fillRect(0, 0, w, h);
  const cx = w * 0.5;
  const cy = h * 0.48;
  const R = Math.hypot(w, h);
  const r0 = Math.min(w, h) * 0.16;
  const rays = 56;
  g.fillStyle(PALETTE.ink, 1);
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * Math.PI * 2 + t * 0.35 + hash(i) * 0.05;
    const inner = r0 * (1 + hash(i + 7) * 0.9);
    const spread = 0.012 + hash(i + 3) * 0.02;
    g.fillTriangle(
      cx + Math.cos(a) * inner,
      cy + Math.sin(a) * inner,
      cx + Math.cos(a - spread) * R,
      cy + Math.sin(a - spread) * R,
      cx + Math.cos(a + spread) * R,
      cy + Math.sin(a + spread) * R,
    );
  }
  // Сияние экрана
  g.fillStyle(PALETTE.monitor, 1).fillCircle(cx, cy, r0 * 1.05);
  g.fillStyle(PALETTE.paper, 1).fillCircle(cx, cy, r0 * 0.7);
  g.fillStyle(PALETTE.white, 1).fillRect(cx - r0 * 0.45, cy - r0 * 0.3, r0 * 0.9, r0 * 0.6);
  g.lineStyle(p, PALETTE.ink, 1).strokeRect(cx - r0 * 0.45, cy - r0 * 0.3, r0 * 0.9, r0 * 0.6);
  // Пиксели мира летят из экрана
  const colors = [
    PALETTE.grass,
    PALETTE.monitor,
    PALETTE.gold,
    PALETTE.leafLight,
    PALETTE.roof,
    PALETTE.waterLight,
  ];
  for (let i = 0; i < 30; i++) {
    const a = hash(i + 100) * Math.PI * 2;
    const k = (t * (0.35 + hash(i + 200) * 0.4) + hash(i + 300)) % 1;
    const d = r0 * 0.6 + k * R * 0.5;
    const s = p * (1 + k * 4);
    const x = cx + Math.cos(a) * d;
    const y = cy + Math.sin(a) * d;
    g.fillStyle(PALETTE.ink, 1).fillRect(x - s / 2 - p / 2, y - s / 2 - p / 2, s + p, s + p);
    g.fillStyle(colors[i % colors.length] ?? PALETTE.gold, 1).fillRect(x - s / 2, y - s / 2, s, s);
  }
}

/** Прибытие: цветной мир игры. Герой — отдельный спрайт поверх. */
function drawArrival(g: G, w: number, h: number): void {
  const p = comicUnit(w, h);
  const bands = [PALETTE.monitor, PALETTE.waterLight, PALETTE.mist];
  const sky = h * 0.62;
  bands.forEach((c, i) => {
    g.fillStyle(c, 1).fillRect(0, (sky * i) / bands.length, w, sky / bands.length + 1);
  });
  // Облака
  g.fillStyle(PALETTE.white, 1);
  for (let i = 0; i < 4; i++) {
    const x = w * (0.1 + hash(i + 40) * 0.8);
    const y = sky * (0.15 + hash(i + 41) * 0.3);
    g.fillRect(x, y, p * 12, p * 3);
    g.fillRect(x + p * 3, y - p * 2, p * 6, p * 2);
  }
  // Холмы и лес
  g.fillStyle(PALETTE.hillGrass, 1);
  for (let i = 0; i < 5; i++) g.fillEllipse(w * (i / 4), sky + p * 2, w * 0.4, h * 0.22);
  for (let i = 0; i < 12; i++) {
    const x = w * (i / 11) + (hash(i + 60) - 0.5) * p * 6;
    const th = p * (8 + hash(i + 61) * 6);
    g.fillStyle(PALETTE.pineDark, 1).fillTriangle(
      x,
      sky - th,
      x - p * 4,
      sky + p * 2,
      x + p * 4,
      sky + p * 2,
    );
    g.fillStyle(PALETTE.pine, 1).fillTriangle(x, sky - th + p * 2, x - p * 2, sky, x + p, sky);
  }
  // Трава
  g.fillStyle(PALETTE.grass, 1).fillRect(0, sky + p * 2, w, h - sky);
  g.fillStyle(PALETTE.grassLight, 1);
  for (let i = 0; i < 40; i++) g.fillRect(hash(i + 80) * w, sky + p * 4 + hash(i + 81) * (h - sky), p, p * 2);
  g.fillStyle(PALETTE.flowerYellow, 1);
  for (let i = 0; i < 8; i++)
    g.fillRect(hash(i + 90) * w, sky + p * 6 + hash(i + 91) * (h - sky - p * 8), p, p);
}

export function drawComicPanel(g: G, id: PanelId, w: number, h: number, t: number): void {
  g.clear();
  switch (id) {
    case 'room':
      return drawRoom(g, w, h);
    case 'screen':
      return drawScreen(g, w, h);
    case 'sleep':
      return drawSleep(g, w, h);
    case 'vortex':
      return drawVortex(g, w, h, t);
    case 'arrival':
      return drawArrival(g, w, h);
  }
}

/** Пузырь реплики: овал с хвостиком к точке (tx, ty). */
export function drawBubble(
  g: G,
  x: number,
  y: number,
  w: number,
  h: number,
  tx: number,
  ty: number,
  line: number,
): void {
  const cx = x + w / 2;
  const cy = y + h / 2;
  const bw = Math.max(w * 0.18, line * 6);
  g.fillStyle(PALETTE.ink, 1).fillTriangle(cx - bw / 2 - line, cy, cx + bw / 2 + line, cy, tx, ty);
  g.fillStyle(PALETTE.ink, 1).fillEllipse(cx, cy, w + line * 2, h + line * 2);
  g.fillStyle(PALETTE.paper, 1).fillEllipse(cx, cy, w, h);
  g.fillTriangle(cx - bw / 2, cy, cx + bw / 2, cy, tx + (cx - tx) * 0.12, ty + (cy - ty) * 0.12);
}

/** Плашка авторского текста. */
export function drawCaption(g: G, x: number, y: number, w: number, h: number, line: number): void {
  g.fillStyle(PALETTE.ink, 1).fillRect(x + line, y + line, w, h);
  g.fillStyle(PALETTE.caption, 1).fillRect(x, y, w, h);
  g.lineStyle(line, PALETTE.ink, 1).strokeRect(x, y, w, h);
}
