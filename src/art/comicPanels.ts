// Рисунки панелей комикса-пролога на Canvas 2D: тушь, скринтон, свет монитора.
// Каждая сцена рисуется в своих «дизайнерских» координатах и вписывается в панель любой формы.
// Случайность — только хэш, без Math.random.
import { PALETTE, type PaletteKey } from './palette';
import type { PanelId } from '../ui/comicLayout';

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

/** Детерминированный «шум» 0..1 по номеру. */
function hash(i: number): number {
  let x = (i * 0x9e3779b1) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 0xffffffff;
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

function rgba(key: PaletteKey, a = 1): string {
  const c = PALETTE[key];
  return `rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},${a})`;
}

/** Сцена dw×dh, вписанная в панель w×h. l, t, r, b — края панели в координатах сцены. */
interface Stage {
  s: number;
  ox: number;
  oy: number;
  l: number;
  t: number;
  r: number;
  b: number;
}

function makeStage(w: number, h: number, dw: number, dh: number, ax = 0.5, ay = 0.5): Stage {
  const s = Math.min(w / dw, h / dh);
  const ox = (w - dw * s) * ax;
  const oy = (h - dh * s) * ay;
  return { s, ox, oy, l: -ox / s, t: -oy / s, r: (w - ox) / s, b: (h - oy) / s };
}

/** Размеры сцен и точка привязки (ax, ay) — куда сцена прижимается в лишнем месте. */
const STAGES: Record<PanelId, [number, number, number, number]> = {
  room: [480, 300, 0.5, 0.5],
  screen: [400, 260, 0.35, 0.5],
  sleep: [360, 260, 0.5, 0.6],
  vortex: [400, 300, 0.5, 0.5],
  arrival: [400, 260, 0.5, 1],
};

function stageFor(id: PanelId, w: number, h: number): Stage {
  const [dw, dh, ax, ay] = STAGES[id];
  return makeStage(w, h, dw, dh, ax, ay);
}

/** Точки сцены, на которые смотрят хвостики пузырей. */
const ANCHORS: Partial<Record<PanelId, [number, number]>> = {
  screen: [70, 100],
};

/** Точка привязки панели (в пикселях панели) или null. */
export function comicAnchor(id: PanelId, w: number, h: number): [number, number] | null {
  const a = ANCHORS[id];
  if (!a) return null;
  const st = stageFor(id, w, h);
  return [st.ox + a[0] * st.s, st.oy + a[1] * st.s];
}

// ── Инструменты ──────────────────────────────────────────────────────────

/** Кэш путей: Path2D создаётся лениво (в тестах без DOM модуль не падает). */
const pathCache = new Map<string, Path2D>();
function P(d: string): Path2D {
  let p = pathCache.get(d);
  if (!p) {
    p = new Path2D(d);
    pathCache.set(d, p);
  }
  return p;
}

function ink(ctx: Ctx, width: number, color: string = rgba('ink')): void {
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
}

function fillStroke(
  ctx: Ctx,
  p: Path2D,
  fill: string | CanvasGradient,
  width: number,
  line: string = rgba('ink'),
): void {
  ctx.fillStyle = fill;
  ctx.fill(p);
  ink(ctx, width, line);
  ctx.stroke(p);
}

function strokes(ctx: Ctx, ds: string[], width: number, color: string = rgba('ink')): void {
  ink(ctx, width, color);
  for (const d of ds) ctx.stroke(P(d));
}

/** Скринтон: сетка точек со сдвигом рядов; k(x, y) — доля радиуса 0..1. */
function halftone(
  ctx: Ctx,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  step: number,
  color: string,
  k: (x: number, y: number) => number,
): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let y = y0, row = 0; y < y1 + step; y += step, row++)
    for (let x = x0 + (row % 2 ? step / 2 : 0); x < x1 + step; x += step) {
      const r = k(x, y) * step * 0.62;
      if (r < 0.15) continue;
      ctx.moveTo(x + r, y);
      ctx.arc(x, y, r, 0, TAU);
    }
  ctx.fill();
}

/** Мягкое круглое свечение. */
function glow(ctx: Ctx, x: number, y: number, r: number, key: PaletteKey, a: number): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(key, a));
  g.addColorStop(0.4, rgba(key, a * 0.4));
  g.addColorStop(1, rgba(key, 0));
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

// ── Экран с игрой (пиксельная картинка) ──────────────────────────────────

/** Кадр игры на мониторе: небо, горы, замок, герой и слизень, сердечки. */
function paintGameScreen(ctx: Ctx, x: number, y: number, w: number, h: number): void {
  const cols = 64;
  const px = w / cols;
  const rows = Math.ceil(h / px);
  const cell = (cx: number, cy: number, cw: number, ch: number, key: PaletteKey): void => {
    ctx.fillStyle = rgba(key);
    ctx.fillRect(x + cx * px, y + cy * px, cw * px + 0.3, ch * px + 0.3);
  };
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  // Небо полосами
  const sky: PaletteKey[] = ['xpBar', 'monitor', 'monitor', 'waterLight', 'mist'];
  const horizon = Math.round(rows * 0.62);
  sky.forEach((k, i) => {
    const a = Math.floor((horizon * i) / sky.length);
    cell(0, a, cols, Math.ceil(horizon / sky.length) + 1, k);
  });
  // Облака
  cell(6, 5, 9, 2, 'white');
  cell(8, 4, 4, 1, 'white');
  cell(40, 8, 11, 2, 'white');
  cell(43, 7, 5, 1, 'white');
  // Дальние горы
  for (let i = 0; i < cols; i++) {
    const m = Math.round(6 + 4 * Math.sin(i * 0.23) + 3 * Math.sin(i * 0.61 + 1));
    cell(i, horizon - m, 1, m, 'stoneLight');
    if (m > 10) cell(i, horizon - m, 1, 2, 'snow');
  }
  // Холмы
  for (let i = 0; i < cols; i++) {
    const m = Math.round(2 + 2 * Math.sin(i * 0.15 + 2));
    cell(i, horizon - m, 1, rows - horizon + m, 'grass');
  }
  cell(0, horizon + 4, cols, rows, 'grassDark');
  for (let i = 0; i < 18; i++)
    cell(
      Math.floor(hash(i + 7) * cols),
      horizon + 2 + Math.floor(hash(i + 9) * (rows - horizon - 3)),
      1,
      1,
      'grassLight',
    );
  // Замок
  const cx = 38;
  const base = horizon + 1;
  cell(cx, base - 12, 16, 12, 'stone');
  for (let i = 0; i < 4; i++) cell(cx + i * 4, base - 14, 2, 2, 'stone');
  cell(cx - 3, base - 18, 5, 18, 'stoneLight');
  cell(cx + 14, base - 18, 5, 18, 'stoneLight');
  cell(cx - 4, base - 21, 7, 3, 'roof');
  cell(cx + 13, base - 21, 7, 3, 'roof');
  cell(cx - 2, base - 23, 3, 2, 'roof');
  cell(cx + 15, base - 23, 3, 2, 'roof');
  cell(cx + 6, base - 6, 4, 6, 'dungeonWallDark');
  cell(cx + 2, base - 9, 1, 2, 'dungeonWallDark');
  cell(cx + 12, base - 9, 1, 2, 'dungeonWallDark');
  cell(cx + 16, base - 28, 1, 5, 'woodDark');
  cell(cx + 17, base - 28, 3, 2, 'flowerRed');
  // Тропа
  for (let i = 0; i < 9; i++) cell(cx + 6 - i * 2, base + i, 4, 1, 'road');
  // Герой и слизень
  const hx = 14;
  const hy = base + 4;
  cell(hx, hy, 3, 2, 'hair');
  cell(hx, hy + 2, 3, 2, 'skin');
  cell(hx - 1, hy + 4, 5, 3, 'tunic');
  cell(hx, hy + 7, 1, 2, 'pants');
  cell(hx + 2, hy + 7, 1, 2, 'pants');
  cell(hx + 4, hy + 1, 1, 5, 'steel');
  cell(24, hy + 5, 4, 3, 'slime');
  cell(25, hy + 4, 2, 1, 'slime');
  cell(25, hy + 5, 1, 1, 'ink');
  cell(27, hy + 5, 1, 1, 'ink');
  // Сердечки
  for (let i = 0; i < 3; i++) {
    const k: PaletteKey = i < 2 ? 'hpBar' : 'hpBarBack';
    cell(2 + i * 5, 2, 1, 1, k);
    cell(4 + i * 5, 2, 1, 1, k);
    cell(2 + i * 5, 3, 3, 1, k);
    cell(3 + i * 5, 4, 1, 1, k);
  }
  cell(cols - 14, 2, 12, 2, 'xpBarBack');
  cell(cols - 14, 2, 8, 2, 'gold');
  ctx.restore();
  // Стекло: блик и лёгкое свечение
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  const gl = ctx.createLinearGradient(x, y, x + w, y + h);
  gl.addColorStop(0, rgba('white', 0.22));
  gl.addColorStop(0.45, rgba('white', 0.04));
  gl.addColorStop(0.46, rgba('white', 0));
  ctx.fillStyle = gl;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

// ── Герой со спины (силуэт) ──────────────────────────────────────────────

/** Голова со спины: лохматые волосы. Координаты сцены «комната». */
const HERO_HAIR =
  'M154 142 C147 134 144 124 146 114 C144 106 146 98 150 93 L145 85 L155 87 C158 81 164 77 170 76 ' +
  'L167 67 L177 74 C182 72 188 73 192 76 L199 69 L199 80 C204 85 206 92 205 99 L211 103 L204 107 ' +
  'C205 116 202 126 198 132 C196 137 192 141 187 143 Z';
const HERO_BODY =
  'M157 134 L191 134 C197 141 205 145 215 148 C227 152 235 160 239 172 L246 202 L214 214 L106 214 ' +
  'L102 198 C104 170 114 155 129 149 C141 145 151 141 157 134 Z';
const HERO_ARM = 'M230 182 C246 194 264 203 284 207 C290 208 293 213 290 217 C270 219 246 216 226 206 Z';
const HERO_PHONES_BAND = 'M146 122 C140 92 160 72 176 71 C194 70 212 90 205 120';
const HERO_FOLDS = [
  'M150 148 C160 160 188 160 200 148',
  'M152 152 C164 166 186 166 198 152',
  'M214 156 C220 168 222 182 228 192',
  'M128 158 C122 172 118 186 118 200',
];
const HERO_HAIR_LIGHT = [
  'M193 77 C199 83 203 90 204 98',
  'M204 108 C204 116 202 124 198 130',
  'M178 75 C184 74 188 75 191 77',
];

/** Силуэт героя со спины с контровым светом от монитора справа. */
function drawHeroBack(ctx: Ctx, lw: number): void {
  const parts = [P(HERO_BODY), P(HERO_ARM), P(HERO_HAIR)];
  // Контровой свет: светлая копия, затем тёмная со сдвигом от источника
  ctx.fillStyle = rgba('comicGlow');
  for (const p of parts) ctx.fill(p);
  ctx.save();
  ctx.translate(-2.2, 1.4);
  ctx.fillStyle = rgba('ink');
  for (const p of parts) ctx.fill(p);
  ctx.restore();
  // Складки капюшона и плеч — едва заметно
  strokes(ctx, HERO_FOLDS, lw * 0.7, rgba('roomLight'));
  strokes(ctx, HERO_HAIR_LIGHT, lw * 0.8, rgba('comicGlow', 0.75));
  // Наушники
  ink(ctx, lw * 2.4, rgba('ink'));
  ctx.stroke(P(HERO_PHONES_BAND));
  ink(ctx, lw * 0.7, rgba('comicGlow', 0.8));
  ctx.stroke(P('M178 69 C194 69 210 88 207 112'));
  for (const [cx, cy, rot] of [
    [146, 124, 0.15],
    [205, 122, -0.15],
  ] as const) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.fillStyle = rgba('ink');
    ctx.beginPath();
    ctx.ellipse(0, 0, 7, 11, 0, 0, TAU);
    ctx.fill();
    ink(ctx, lw * 0.8, rgba('comicGlow', cx > 170 ? 0.9 : 0.25));
    ctx.beginPath();
    ctx.ellipse(0, 0, 7, 11, 0, -1.2, 1.2);
    ctx.stroke();
    ctx.restore();
  }
}

// ── Мелкие детали ────────────────────────────────────────────────────────

/** Настенные часы: 4:12 ночи, как в подписи. */
function drawClock(ctx: Ctx, x: number, y: number, r: number, lw: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = rgba('comicShade');
  ctx.fill();
  ink(ctx, lw);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y, r * 0.78, 0, TAU);
  ctx.fillStyle = rgba('comicGlow', 0.85);
  ctx.fill();
  ink(ctx, lw * 0.4, rgba('ink', 0.8));
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const k = i % 3 === 0 ? 0.55 : 0.64;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * k, y + Math.sin(a) * r * k);
    ctx.lineTo(x + Math.cos(a) * r * 0.72, y + Math.sin(a) * r * 0.72);
    ctx.stroke();
  }
  const hand = (turns: number, len: number, wdt: number): void => {
    const a = turns * TAU - Math.PI / 2;
    ink(ctx, wdt);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * r * len, y + Math.sin(a) * r * len);
    ctx.stroke();
  };
  hand((4 + 12 / 60) / 12, 0.42, lw * 0.9);
  hand(12 / 60, 0.62, lw * 0.6);
  ctx.fillStyle = rgba('flowerRed');
  ctx.beginPath();
  ctx.arc(x, y, r * 0.1, 0, TAU);
  ctx.fill();
}

/** Гирлянда: провод провисает, лампочки светятся разными цветами. */
function drawGarland(ctx: Ctx, x0: number, x1: number, y: number, sag: number, n: number, lw: number): void {
  const at = (k: number): [number, number] => [x0 + (x1 - x0) * k, y + Math.sin(k * Math.PI) * sag];
  ink(ctx, lw * 0.5);
  ctx.beginPath();
  for (let i = 0; i <= 40; i++) {
    const [px, py] = at(i / 40);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
  const colors: PaletteKey[] = ['fireLight', 'flowerRed', 'shardForest', 'monitor', 'nullGlow'];
  for (let i = 1; i < n; i++) {
    const [px, py] = at(i / n);
    const c = colors[i % colors.length] ?? 'fireLight';
    glow(ctx, px, py + 3, 9, c, 0.55);
    ctx.fillStyle = rgba(c);
    ctx.beginPath();
    ctx.ellipse(px, py + 3, 1.6, 2.4, 0, 0, TAU);
    ctx.fill();
    ink(ctx, lw * 0.35);
    ctx.stroke();
  }
}

/** Кружка; steam — пар над ней. */
function drawMug(ctx: Ctx, x: number, y: number, lw: number, steam: boolean): void {
  fillStroke(
    ctx,
    P(`M${x + 11} ${y + 3} C${x + 17} ${y + 3} ${x + 17} ${y + 11} ${x + 11} ${y + 11}`),
    'rgba(0,0,0,0)',
    lw * 0.8,
  );
  fillStroke(
    ctx,
    P(`M${x} ${y} L${x + 12} ${y} L${x + 11} ${y + 14} L${x + 1} ${y + 14} Z`),
    rgba('roofDark'),
    lw * 0.8,
  );
  ink(ctx, lw * 0.6, rgba('comicGlow', 0.6));
  ctx.stroke(P(`M${x + 9} ${y + 2} L${x + 8.5} ${y + 12}`));
  if (!steam) return;
  strokes(
    ctx,
    [
      `M${x + 4} ${y - 3} C${x + 1} ${y - 8} ${x + 7} ${y - 11} ${x + 4} ${y - 16}`,
      `M${x + 8} ${y - 4} C${x + 5} ${y - 9} ${x + 11} ${y - 13} ${x + 8} ${y - 19}`,
    ],
    lw * 0.5,
    rgba('comicGlow', 0.45),
  );
}

/** Стикер-заметка: жёлтый квадратик с каракулями. */
function drawSticky(ctx: Ctx, x: number, y: number, rot: number, key: PaletteKey, lw: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  fillStroke(ctx, P('M-6 -6 L6 -6 L6 6 L-6 6 Z'), rgba(key), lw * 0.5);
  strokes(ctx, ['M-4 -2 C-2 -3 1 -1 4 -2', 'M-4 1 C-1 0 1 2 3 1', 'M-4 4 L0 4'], lw * 0.35, rgba('ink', 0.7));
  ctx.restore();
}

/** Цветок в горшке. */
function drawPlant(ctx: Ctx, x: number, base: number, lw: number): void {
  const leaves = [
    `M${x} ${base - 9} C${x - 10} ${base - 14} ${x - 12} ${base - 24} ${x - 6} ${base - 26} C${x - 4} ${base - 20} ${x - 2} ${base - 14} ${x} ${base - 9} Z`,
    `M${x} ${base - 9} C${x + 9} ${base - 15} ${x + 12} ${base - 26} ${x + 5} ${base - 30} C${x + 3} ${base - 22} ${x + 2} ${base - 15} ${x} ${base - 9} Z`,
    `M${x} ${base - 9} C${x - 2} ${base - 20} ${x + 1} ${base - 30} ${x} ${base - 34} C${x + 3} ${base - 26} ${x + 2} ${base - 18} ${x} ${base - 9} Z`,
  ];
  for (const d of leaves) fillStroke(ctx, P(d), rgba('leaf'), lw * 0.6);
  fillStroke(
    ctx,
    P(`M${x - 6} ${base - 10} L${x + 6} ${base - 10} L${x + 5} ${base} L${x - 5} ${base} Z`),
    rgba('roof'),
    lw * 0.7,
  );
}

/** Четырёхлучевая искра. */
function sparkle(ctx: Ctx, x: number, y: number, r: number, key: PaletteKey): void {
  ctx.fillStyle = rgba(key);
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.fill();
}

/** Банка энергетика крупно, с каплями конденсата. */
function drawCan(ctx: Ctx, x: number, y: number, w: number, h: number, lw: number): void {
  fillStroke(ctx, P(`M${x} ${y} L${x + w} ${y} L${x + w} ${y + h} L${x} ${y + h} Z`), rgba('tunicShade'), lw);
  fillStroke(
    ctx,
    P(`M${x} ${y + h * 0.3} L${x + w} ${y + h * 0.3} L${x + w} ${y + h * 0.62} L${x} ${y + h * 0.62} Z`),
    rgba('shardForest'),
    lw * 0.7,
  );
  strokes(
    ctx,
    [
      `M${x + w * 0.2} ${y + h * 0.38} L${x + w * 0.5} ${y + h * 0.46} L${x + w * 0.35} ${y + h * 0.5} L${x + w * 0.7} ${y + h * 0.58}`,
    ],
    lw * 0.8,
    rgba('ink'),
  );
  ink(ctx, lw * 1.4, rgba('comicGlow', 0.55));
  ctx.stroke(P(`M${x + w * 0.78} ${y + h * 0.06} L${x + w * 0.78} ${y + h * 0.94}`));
  fillStroke(
    ctx,
    P(
      `M${x} ${y} C${x} ${y - h * 0.08} ${x + w} ${y - h * 0.08} ${x + w} ${y} C${x + w} ${y + h * 0.05} ${x} ${y + h * 0.05} ${x} ${y} Z`,
    ),
    rgba('metal'),
    lw * 0.7,
  );
  ctx.fillStyle = rgba('comicGlow', 0.7);
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.ellipse(
      x + w * (0.12 + hash(i + 900) * 0.6),
      y + h * (0.1 + hash(i + 901) * 0.8),
      0.9,
      1.4,
      0,
      0,
      TAU,
    );
    ctx.fill();
  }
}

// ── 1. Комната ───────────────────────────────────────────────────────────

function paintRoom(ctx: Ctx, st: Stage): void {
  const lw = 2.2;
  ctx.fillStyle = rgba('room');
  ctx.fillRect(st.l, st.t, st.r - st.l, st.b - st.t);
  // Свет монитора по стене + скринтон
  glow(ctx, 300, 130, 330, 'monitor', 0.5);
  halftone(ctx, st.l, st.t, st.r, st.b, 5, rgba('comicGlow', 0.22), (x, y) =>
    clamp01(1 - Math.hypot(x - 300, (y - 130) * 1.3) / 260),
  );
  // Полка с книгами справа
  fillStroke(ctx, P('M392 150 L478 150 L478 156 L392 156 Z'), rgba('roomLight'), lw);
  const books: [number, number, PaletteKey][] = [
    [396, 30, 'roofDark'],
    [405, 26, 'comicShade'],
    [413, 32, 'npcGreenDark'],
    [422, 24, 'tunicShade'],
    [432, 28, 'comicShade'],
  ];
  for (const [bx, bh, k] of books)
    fillStroke(
      ctx,
      P(`M${bx} 150 L${bx} ${150 - bh} L${bx + 8} ${150 - bh} L${bx + 8} 150 Z`),
      rgba(k),
      lw * 0.8,
    );
  fillStroke(ctx, P('M442 150 L452 124 L459 126 L450 150 Z'), rgba('roofDark'), lw * 0.8);
  drawPlant(ctx, 468, 150, lw);
  drawGarland(ctx, 118, 392, 14, 16, 13, lw);
  drawClock(ctx, 188, 46, 13, lw);
  // Плакат с мечом
  fillStroke(ctx, P('M410 34 L462 30 L466 104 L414 108 Z'), rgba('roomLight'), lw);
  strokes(ctx, ['M424 92 L452 46', 'M430 72 L442 80', 'M422 94 L418 100'], lw * 1.4, rgba('comicGlow', 0.55));
  // Окно с полумесяцем и шторами
  ctx.fillStyle = rgba('night');
  ctx.fillRect(30, 36, 78, 118);
  const sky = ctx.createLinearGradient(0, 36, 0, 154);
  sky.addColorStop(0, rgba('night'));
  sky.addColorStop(1, rgba('nullMid', 0.8));
  ctx.fillStyle = sky;
  ctx.fillRect(30, 36, 78, 118);
  glow(ctx, 86, 62, 34, 'comicGlow', 0.35);
  ctx.fillStyle = rgba('paper');
  ctx.beginPath();
  ctx.arc(86, 62, 12, 0, TAU);
  ctx.fill();
  ctx.fillStyle = rgba('night');
  ctx.beginPath();
  ctx.arc(80, 57, 11, 0, TAU);
  ctx.fill();
  ctx.fillStyle = rgba('paper');
  for (let i = 0; i < 9; i++) {
    const sx = 33 + hash(i + 11) * 72;
    const sy = 40 + hash(i + 12) * 100;
    const r = 0.6 + hash(i + 13) * 0.9;
    ctx.fillRect(sx - r / 2, sy - r / 2, r, r);
  }
  fillStroke(
    ctx,
    P('M28 34 L110 34 L110 156 L28 156 Z M33 39 L33 151 L105 151 L105 39 Z'),
    rgba('roomLight'),
    lw,
  );
  fillStroke(ctx, P('M66 36 L72 36 L72 154 L66 154 Z'), rgba('roomLight'), lw * 0.8);
  fillStroke(ctx, P('M30 92 L108 92 L108 97 L30 97 Z'), rgba('roomLight'), lw * 0.8);
  fillStroke(ctx, P('M22 154 L116 154 L118 162 L20 162 Z'), rgba('roomLight'), lw);
  const curtain = (d: string, folds: string[]): void => {
    fillStroke(ctx, P(d), rgba('comicShade'), lw);
    strokes(ctx, folds, lw * 0.7, rgba('ink', 0.7));
  };
  curtain('M14 28 L42 28 C40 60 46 100 38 140 C36 156 30 170 34 182 L8 184 C10 140 8 80 14 28 Z', [
    'M24 34 C22 80 26 130 20 178',
    'M33 34 C32 70 36 110 28 150',
  ]);
  curtain('M98 28 L126 28 C132 80 130 140 134 184 L106 182 C110 170 104 156 102 140 C96 100 100 60 98 28 Z', [
    'M116 34 C118 80 116 130 122 178',
    'M107 34 C106 70 110 110 112 150',
  ]);
  ink(ctx, lw * 1.2);
  ctx.stroke(P('M4 27 L136 27'));
  // Стол
  const desk = ctx.createLinearGradient(0, 206, 0, 224);
  desk.addColorStop(0, rgba('comicShade'));
  desk.addColorStop(1, rgba('roomLight'));
  fillStroke(ctx, P(`M118 208 L${st.r + 10} 208 L${st.r + 10} 222 L112 222 Z`), desk, lw);
  fillStroke(ctx, P(`M112 222 L${st.r + 10} 222 L${st.r + 10} 232 L112 232 Z`), rgba('ink'), lw);
  fillStroke(ctx, P(`M122 232 L132 232 L132 ${st.b + 10} L122 ${st.b + 10} Z`), rgba('roomLight'), lw);
  fillStroke(ctx, P(`M440 232 L450 232 L450 ${st.b + 10} L440 ${st.b + 10} Z`), rgba('roomLight'), lw);
  glow(ctx, 300, 212, 110, 'monitor', 0.35);
  // Монитор
  fillStroke(ctx, P('M292 178 L308 178 L310 206 L290 206 Z'), rgba('roomLight'), lw);
  fillStroke(ctx, P('M270 206 C270 202 330 202 330 206 C330 211 270 211 270 206 Z'), rgba('roomLight'), lw);
  glow(ctx, 300, 131, 120, 'comicGlow', 0.35);
  fillStroke(
    ctx,
    P(
      'M227 78 L373 78 Q378 78 378 83 L378 179 Q378 184 373 184 L227 184 Q222 184 222 179 L222 83 Q222 78 227 78 Z',
    ),
    rgba('ink'),
    lw,
  );
  paintGameScreen(ctx, 229, 85, 142, 92);
  drawSticky(ctx, 370, 88, 0.12, 'caption', lw);
  drawSticky(ctx, 230, 174, -0.15, 'flowerBlue', lw);
  // Веб-камера на мониторе
  fillStroke(
    ctx,
    P('M292 72 L308 72 Q311 72 311 75 L311 78 L289 78 L289 75 Q289 72 292 72 Z'),
    rgba('ink'),
    lw * 0.6,
  );
  ctx.fillStyle = rgba('flowerRed');
  ctx.beginPath();
  ctx.arc(304, 75, 1.2, 0, TAU);
  ctx.fill();
  drawMug(ctx, 458, 194, lw, true);
  // Клавиатура, мышь, банки
  fillStroke(ctx, P('M238 212 L336 212 L340 219 L234 219 Z'), rgba('comicShade'), lw * 0.8);
  ink(ctx, 0.9, rgba('comicGlow', 0.6));
  for (let i = 0; i < 14; i++) ctx.strokeRect(240 + i * 6.9, 213.5, 4.6, 1.8);
  fillStroke(
    ctx,
    P('M350 213 C350 209 364 209 364 213 C364 217 350 217 350 213 Z'),
    rgba('comicShade'),
    lw * 0.8,
  );
  ink(ctx, lw * 0.6);
  ctx.stroke(P('M357 209 C358 200 370 196 372 186'));
  for (const [cx, tilt] of [
    [398, 0],
    [414, 0],
  ] as const) {
    fillStroke(
      ctx,
      P(`M${cx} 186 L${cx + 11} 186 L${cx + 11 + tilt} 210 L${cx} 210 Z`),
      rgba('tunicShade'),
      lw * 0.8,
    );
    ink(ctx, 2, rgba('comicGlow', 0.55));
    ctx.stroke(P(`M${cx + 3} 189 L${cx + 3} 207`));
    fillStroke(
      ctx,
      P(`M${cx} 186 C${cx} 183 ${cx + 11} 183 ${cx + 11} 186 C${cx + 11} 188 ${cx} 188 ${cx} 186 Z`),
      rgba('metal'),
      lw * 0.6,
    );
  }
  fillStroke(ctx, P('M426 206 L446 202 L450 209 L430 213 Z'), rgba('tunicShade'), lw * 0.8);
  // Герой и кресло (кресло ближе к зрителю)
  ctx.save();
  ctx.translate(32, 0);
  drawHeroBack(ctx, lw);
  const chair = P(
    `M122 ${st.b + 10} L124 198 C124 186 130 178 140 176 L202 176 C212 178 218 186 218 198 L220 ${st.b + 10} Z`,
  );
  fillStroke(ctx, chair, rgba('roomLight'), lw * 1.2);
  ink(ctx, lw * 0.8, rgba('comicGlow', 0.6));
  ctx.stroke(P('M212 181 C216 186 217 192 217 202 L218 260'));
  ctx.setLineDash([3, 3]);
  strokes(ctx, ['M138 190 L140 300', 'M202 190 L200 300'], lw * 0.6, rgba('ink', 0.8));
  ctx.setLineDash([]);
  fillStroke(
    ctx,
    P('M146 186 L196 186 C200 186 200 196 196 196 L146 196 C142 196 142 186 146 186 Z'),
    rgba('comicShade'),
    lw * 0.8,
  );
  ctx.restore();
  // Виньетка: углы панели темнее
  const v = ctx.createRadialGradient(300, 140, 160, 300, 140, 420);
  v.addColorStop(0, rgba('ink', 0));
  v.addColorStop(1, rgba('ink', 0.55));
  ctx.fillStyle = v;
  ctx.fillRect(st.l, st.t, st.r - st.l, st.b - st.t);
}

// ── 2. Экран через плечо ─────────────────────────────────────────────────

function paintScreen(ctx: Ctx, st: Stage): void {
  const lw = 2.4;
  ctx.fillStyle = rgba('room');
  ctx.fillRect(st.l, st.t, st.r - st.l, st.b - st.t);
  glow(ctx, 244, 110, 300, 'monitor', 0.6);
  halftone(ctx, st.l, st.t, st.r, st.b, 5, rgba('comicGlow', 0.2), (x, y) =>
    clamp01(1 - Math.hypot(x - 244, y - 110) / 250),
  );
  // Стол
  fillStroke(
    ctx,
    P(`M${st.l - 10} 232 L${st.r + 10} 226 L${st.r + 10} ${st.b + 10} L${st.l - 10} ${st.b + 10} Z`),
    rgba('roomLight'),
    lw,
  );
  glow(ctx, 244, 236, 140, 'monitor', 0.4);
  // Подставка и монитор
  fillStroke(ctx, P('M232 204 L256 204 L258 232 L230 232 Z'), rgba('roomLight'), lw);
  fillStroke(ctx, P('M196 232 C196 226 292 226 292 232 C292 238 196 238 196 232 Z'), rgba('roomLight'), lw);
  glow(ctx, 244, 110, 200, 'comicGlow', 0.3);
  fillStroke(
    ctx,
    P(
      'M102 12 L386 12 Q394 12 394 20 L394 198 Q394 206 386 206 L102 206 Q94 206 94 198 L94 20 Q94 12 102 12 Z',
    ),
    rgba('ink'),
    lw,
  );
  paintGameScreen(ctx, 104, 22, 280, 174);
  ink(ctx, 1.2, rgba('roomLight'));
  ctx.stroke(P('M99 17 L389 17 L389 201 L99 201 Z'));
  drawSticky(ctx, 384, 30, 0.18, 'caption', lw);
  drawSticky(ctx, 380, 52, -0.1, 'shardForest', lw);
  fillStroke(
    ctx,
    P('M232 4 L256 4 Q260 4 260 8 L260 12 L228 12 L228 8 Q228 4 232 4 Z'),
    rgba('ink'),
    lw * 0.6,
  );
  ctx.fillStyle = rgba('flowerRed');
  ctx.beginPath();
  ctx.arc(250, 8, 1.6, 0, TAU);
  ctx.fill();
  drawCan(ctx, 352, 196, 30, 56, lw);
  // Затылок и плечо героя крупно, слева снизу
  ctx.save();
  ctx.translate(-305, -62);
  ctx.scale(2.1, 2.1);
  drawHeroBack(ctx, lw / 2.1);
  ctx.restore();
}

// ── 3. Уснул на руках ────────────────────────────────────────────────────

const HEAD_SKIN =
  'M-40 -20 C-40 -48 -10 -60 18 -56 C40 -52 52 -36 52 -18 C52 -10 50 -6 51 -2 C52 2 55 6 60 14 ' +
  'C63 19 60 23 54 24 C53 26 55 29 55 31 C55 33 52 34 52 35 C54 37 54 40 51 42 C49 44 50 47 49 50 ' +
  'C48 58 40 62 30 62 C16 62 2 56 -8 48 L-18 74 L-46 64 C-46 40 -44 10 -40 -20 Z';
const HEAD_HAIR =
  'M-46 40 C-60 18 -62 -14 -50 -36 L-62 -42 L-44 -48 C-38 -56 -32 -62 -24 -64 L-30 -76 L-12 -70 ' +
  'C0 -74 10 -74 18 -72 L18 -84 L30 -70 C42 -66 52 -56 60 -42 L50 -40 L58 -26 L45 -30 L48 -14 L36 -27 ' +
  'L31 -13 L24 -28 C12 -28 2 -22 -4 -12 L0 -2 L-10 -6 C-20 -2 -28 10 -30 26 L-34 40 Z';
const HEAD_EAR = 'M-6 -4 C-16 -10 -24 0 -20 14 C-18 24 -10 27 -5 21';

function drawSleepingHead(ctx: Ctx, lw: number): void {
  const skin = P(HEAD_SKIN);
  ctx.fillStyle = rgba('comicGlow');
  ctx.fill(skin);
  // Тень на затылке (свет спереди, от монитора)
  ctx.save();
  ctx.clip(skin);
  const sh = ctx.createLinearGradient(-50, 0, 30, 0);
  sh.addColorStop(0, rgba('waterLight', 0.85));
  sh.addColorStop(0.6, rgba('waterLight', 0.35));
  sh.addColorStop(1, rgba('waterLight', 0));
  ctx.fillStyle = sh;
  ctx.fillRect(-60, -70, 130, 150);
  halftone(ctx, -60, -70, 10, 80, 4, rgba('comicShade', 0.45), (x) => clamp01((-x + 10) / 60));
  ctx.restore();
  ink(ctx, lw);
  ctx.stroke(skin);
  // Ухо
  fillStroke(ctx, P(HEAD_EAR + ' Z'), rgba('mist'), lw * 0.9);
  strokes(ctx, ['M-10 2 C-16 4 -16 12 -12 16'], lw * 0.6);
  // Волосы
  fillStroke(ctx, P(HEAD_HAIR), rgba('ink'), lw);
  strokes(
    ctx,
    ['M-20 -60 C-6 -66 16 -66 34 -60', 'M-48 -18 C-50 -30 -46 -40 -40 -46', 'M40 -58 C46 -54 52 -48 56 -42'],
    lw * 1.1,
    rgba('comicGlow', 0.6),
  );
  // Закрытый глаз, ресницы, бровь
  strokes(ctx, ['M25 3 C31 9 39 9 44 3'], lw * 1.3);
  strokes(ctx, ['M28 6 L25 10', 'M33 8 L32 12', 'M38 8 L39 12'], lw * 0.7);
  strokes(ctx, ['M21 -10 C30 -15 40 -14 47 -9'], lw * 1.2);
  // Ноздря, рот, румянец штрихами
  strokes(ctx, ['M51 18 C54 21 56 21 57 18', 'M52 34 C48 35 45 35 42 33'], lw * 0.8);
  strokes(ctx, ['M22 20 L18 26', 'M28 20 L24 26', 'M34 20 L30 26'], lw * 0.6, rgba('flowerRed', 0.7));
  // Пузырь сна у носа
  ctx.fillStyle = rgba('comicGlow', 0.18);
  ctx.beginPath();
  ctx.arc(70, 22, 10, 0, TAU);
  ctx.fill();
  ink(ctx, lw * 0.6, rgba('comicGlow'));
  ctx.stroke();
  strokes(ctx, ['M63 19 C64 15 67 13 71 13'], lw * 0.9, rgba('white'));
}

function paintSleep(ctx: Ctx, st: Stage): void {
  const lw = 2.2;
  ctx.fillStyle = rgba('room');
  ctx.fillRect(st.l, st.t, st.r - st.l, st.b - st.t);
  glow(ctx, st.r + 10, 90, 360, 'monitor', 0.6);
  halftone(ctx, st.l, st.t, st.r, st.b, 5, rgba('comicGlow', 0.18), (x, y) =>
    clamp01(1 - Math.hypot(x - st.r, y - 90) / 330),
  );
  // Лучи от монитора
  for (const [a, b] of [
    [30, 70],
    [110, 150],
    [190, 215],
  ] as const) {
    const beam = ctx.createLinearGradient(st.r, 0, 120, 0);
    beam.addColorStop(0, rgba('comicGlow', 0.16));
    beam.addColorStop(1, rgba('comicGlow', 0));
    ctx.fillStyle = beam;
    ctx.beginPath();
    ctx.moveTo(st.r + 10, a * 0.6);
    ctx.lineTo(st.r + 10, b * 0.6);
    ctx.lineTo(80, b + 40);
    ctx.lineTo(80, a + 20);
    ctx.closePath();
    ctx.fill();
  }
  // Стол
  const desk = ctx.createLinearGradient(st.l, 0, st.r, 0);
  desk.addColorStop(0, rgba('roomLight'));
  desk.addColorStop(1, rgba('comicShade'));
  fillStroke(
    ctx,
    P(`M${st.l - 10} 196 L${st.r + 10} 178 L${st.r + 10} ${st.b + 10} L${st.l - 10} ${st.b + 10} Z`),
    desk,
    lw,
  );
  // Клавиатура на краю света
  fillStroke(ctx, P(`M292 170 L${st.r + 10} 160 L${st.r + 10} 176 L296 186 Z`), rgba('comicShade'), lw * 0.8);
  ink(ctx, 1, rgba('comicGlow', 0.6));
  for (let i = 0; i < 10; i++) {
    const kx = 298 + i * 9;
    ctx.stroke(P(`M${kx} ${172 - i * 1.3} L${kx + 6} ${171 - i * 1.3}`));
  }
  // Упавшая банка
  fillStroke(ctx, P('M20 214 L52 206 L56 220 L24 228 Z'), rgba('tunicShade'), lw * 0.9);
  fillStroke(ctx, P('M52 206 C58 205 61 219 56 220 C52 221 49 207 52 206 Z'), rgba('metal'), lw * 0.7);
  // Спина и плечо в капюшоне
  fillStroke(
    ctx,
    P(`M${st.l - 10} 120 C30 96 80 98 112 120 C134 136 146 160 148 196 L${st.l - 10} 220 Z`),
    rgba('roomLight'),
    lw,
  );
  strokes(
    ctx,
    ['M40 112 C70 116 96 132 108 152', 'M60 104 C90 108 110 120 124 136'],
    lw * 0.7,
    rgba('ink', 0.8),
  );
  // Наушники съехали на шею
  ctx.save();
  ctx.translate(175, 118);
  ctx.rotate(0.38);
  drawSleepingHead(ctx, lw);
  ctx.restore();
  // Руки-подушка в рукавах толстовки и кисть
  const sleeve = P(
    'M30 252 C24 214 60 190 110 184 C150 180 170 188 196 183 C230 176 270 176 296 186 C320 196 320 222 300 236 C240 252 100 258 30 252 Z',
  );
  const sg = ctx.createLinearGradient(30, 0, 320, 0);
  sg.addColorStop(0, rgba('roomLight'));
  sg.addColorStop(1, rgba('tunicShade'));
  fillStroke(ctx, sleeve, sg, lw * 1.1);
  strokes(
    ctx,
    [
      'M120 190 C135 200 140 215 132 232',
      'M168 192 C176 204 178 220 172 238',
      'M250 186 C262 198 262 212 255 228',
      'M284 184 C300 200 302 220 292 234',
    ],
    lw * 0.8,
  );
  strokes(ctx, ['M200 186 C240 178 272 178 294 188'], lw * 0.9, rgba('comicGlow', 0.6));
  fillStroke(
    ctx,
    P('M298 194 C312 188 328 194 332 204 C336 214 324 222 306 220 C300 212 298 202 298 194 Z'),
    rgba('comicGlow'),
    lw,
  );
  strokes(ctx, ['M312 206 C318 206 324 208 328 212', 'M310 213 C316 214 321 216 324 218'], lw * 0.6);
  // Телефон с уведомлением и крошки печенья
  fillStroke(ctx, P('M322 236 L352 228 L357 244 L327 252 Z'), rgba('ink'), lw * 0.9);
  glow(ctx, 340, 240, 34, 'monitor', 0.4);
  ctx.fillStyle = rgba('monitor', 0.85);
  ctx.fill(P('M326 237 L350 231 L354 242 L330 249 Z'));
  ctx.fillStyle = rgba('comicGlow');
  ctx.fill(P('M329 238 L345 234 L346 237 L330 241 Z'));
  ctx.fillStyle = rgba('bread');
  for (let i = 0; i < 7; i++) {
    ctx.beginPath();
    ctx.arc(280 + hash(i + 70) * 36, 244 + hash(i + 71) * 10, 1 + hash(i + 72) * 1.2, 0, TAU);
    ctx.fill();
  }
}

// ── 4. Вихрь ─────────────────────────────────────────────────────────────

/** Падающий герой целиком: толстовка, джинсы, кеды, испуганное лицо. Центр — пояс. */
function drawFallingHero(ctx: Ctx): void {
  const arms = ['M-15 -32 L-33 -50 L-40 -72', 'M15 -32 L34 -46 L44 -68'];
  const legs = ['M-8 6 L-16 32 L-22 56', 'M8 6 L22 28 L32 50'];
  const torso = P('M-19 -38 C-6 -44 6 -44 19 -38 C23 -22 21 -4 17 10 L-17 10 C-21 -4 -23 -22 -19 -38 Z');
  const head = P(
    'M0 -70 C10 -70 16 -63 16 -54 C16 -45 9 -39 0 -39 C-9 -39 -16 -45 -16 -54 C-16 -63 -10 -70 0 -70 Z',
  );
  const hair = P(
    'M-17 -52 C-19 -66 -8 -74 2 -73 L5 -82 L10 -72 C16 -70 20 -64 18 -55 L23 -56 L17 -48 ' +
      'C14 -58 6 -61 -1 -59 L-4 -64 L-8 -57 C-12 -57 -15 -55 -17 -52 Z',
  );
  const hands: [number, number][] = [
    [-41, -75],
    [45, -71],
  ];
  const shoes: [number, number, number][] = [
    [-23, 59, 1.9],
    [34, 52, 0.95],
  ];
  // Белый ореол, чтобы фигура читалась поверх линий
  ink(ctx, 0, rgba('paper'));
  for (const d of [...arms, ...legs]) {
    ctx.lineWidth = 24;
    ctx.stroke(P(d));
  }
  ctx.lineWidth = 12;
  for (const p of [torso, head, hair]) ctx.stroke(p);
  // Ноги в джинсах и кеды
  for (const d of legs) {
    ink(ctx, 16);
    ctx.stroke(P(d));
    ink(ctx, 11.5, rgba('tunicShade'));
    ctx.stroke(P(d));
  }
  for (const [x, y, a] of shoes) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    fillStroke(ctx, P('M-5 -4 C4 -6 12 -3 12 2 C12 5 -5 6 -6 2 Z'), rgba('white'), 2.2);
    ctx.restore();
  }
  // Толстовка
  fillStroke(ctx, torso, rgba('tunic'), 2.6);
  strokes(ctx, ['M-12 -6 C-4 -2 4 -2 12 -6', 'M-4 -36 L-5 -24', 'M4 -36 L5 -24'], 1.6);
  for (const d of arms) {
    ink(ctx, 14);
    ctx.stroke(P(d));
    ink(ctx, 9.5, rgba('tunic'));
    ctx.stroke(P(d));
  }
  for (const [x, y] of hands) {
    ctx.beginPath();
    ctx.arc(x, y, 5.5, 0, TAU);
    ctx.fillStyle = rgba('skin');
    ctx.fill();
    ink(ctx, 2.2);
    ctx.stroke();
  }
  // Голова: испуганное лицо
  fillStroke(ctx, head, rgba('skin'), 2.6);
  fillStroke(ctx, hair, rgba('hair'), 2.2);
  ctx.fillStyle = rgba('ink');
  for (const ex of [-5.5, 5.5]) {
    ctx.beginPath();
    ctx.ellipse(ex, -51, 1.9, 2.8, 0, 0, TAU);
    ctx.fill();
  }
  strokes(ctx, ['M-9 -58 L-3 -60', 'M3 -60 L9 -58'], 1.6);
  ctx.beginPath();
  ctx.ellipse(0, -44.5, 2.6, 3, 0, 0, TAU);
  ctx.fill();
}

function paintVortex(ctx: Ctx, st: Stage, t: number): void {
  ctx.fillStyle = rgba('paper');
  ctx.fillRect(st.l, st.t, st.r - st.l, st.b - st.t);
  const cx = 200;
  const cy = 145;
  const R = Math.hypot(st.r - st.l, st.b - st.t);
  const r0 = 46;
  // Спиральные линии концентрации
  ctx.fillStyle = rgba('ink');
  const rays = 64;
  for (let i = 0; i < rays; i++) {
    const a = (i / rays) * TAU + t * 0.4 + hash(i) * 0.05;
    const inner = r0 * (1.05 + hash(i + 7) * 1.1);
    const spread = 0.01 + hash(i + 3) * 0.022;
    const twist = 0.35;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.quadraticCurveTo(
      cx + Math.cos(a + twist - spread) * R * 0.35,
      cy + Math.sin(a + twist - spread) * R * 0.35,
      cx + Math.cos(a + twist * 1.4 - spread) * R,
      cy + Math.sin(a + twist * 1.4 - spread) * R,
    );
    ctx.lineTo(cx + Math.cos(a + twist * 1.4 + spread) * R, cy + Math.sin(a + twist * 1.4 + spread) * R);
    ctx.quadraticCurveTo(
      cx + Math.cos(a + twist + spread) * R * 0.35,
      cy + Math.sin(a + twist + spread) * R * 0.35,
      cx + Math.cos(a) * inner,
      cy + Math.sin(a) * inner,
    );
    ctx.fill();
  }
  // Сияющий экран в центре
  glow(ctx, cx, cy, r0 * 2.4, 'monitor', 0.9);
  ctx.fillStyle = rgba('comicGlow');
  ctx.beginPath();
  ctx.arc(cx, cy, r0 * 0.95, 0, TAU);
  ctx.fill();
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(Math.sin(t * 0.8) * 0.08);
  fillStroke(ctx, P('M-34 -24 L34 -24 L34 24 L-34 24 Z'), rgba('ink'), 2.4);
  paintGameScreen(ctx, -30, -20, 60, 40);
  ctx.restore();
  // Пиксели мира вылетают из экрана
  const colors: PaletteKey[] = ['grass', 'monitor', 'gold', 'leafLight', 'roof', 'waterLight', 'slime'];
  for (let i = 0; i < 36; i++) {
    const a = hash(i + 100) * TAU + t * 0.4;
    const k = (t * (0.3 + hash(i + 200) * 0.4) + hash(i + 300)) % 1;
    const d = r0 * 0.9 + k * R * 0.45;
    const s = 2 + k * 9;
    const x = cx + Math.cos(a) * d;
    const y = cy + Math.sin(a) * d;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a + k * 2);
    ctx.fillStyle = rgba('ink');
    ctx.fillRect(-s / 2 - 1.5, -s / 2 - 1.5, s + 3, s + 3);
    ctx.fillStyle = rgba(colors[i % colors.length] ?? 'gold');
    ctx.fillRect(-s / 2, -s / 2, s, s);
    ctx.restore();
  }
  // Кольца искажения вокруг экрана
  ink(ctx, 1.6, rgba('monitor', 0.8));
  for (let i = 0; i < 3; i++) {
    const k = (t * 0.6 + i / 3) % 1;
    ctx.beginPath();
    ctx.ellipse(cx, cy, r0 * (1.1 + k * 1.6), r0 * (0.8 + k * 1.2), t * 0.3 + i, 0.3, 2.6);
    ctx.stroke();
  }
  // Вещи со стола летят по спирали: банка, мышь, клавиши
  const junk = (k: number, i: number): [number, number, number] => {
    const a = t * 0.9 + i * 2.1;
    const d = r0 * 1.4 + ((k + t * 0.15) % 1) * 140;
    return [cx + Math.cos(a) * d * 1.3, cy + Math.sin(a) * d * 0.8, a * 2];
  };
  {
    const [x, y, a] = junk(0.2, 0);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    drawCan(ctx, -6, -11, 12, 22, 1.6);
    ctx.restore();
  }
  {
    const [x, y, a] = junk(0.6, 1);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    fillStroke(ctx, P('M-6 0 C-6 -10 6 -10 6 0 C6 8 -6 8 -6 0 Z'), rgba('comicShade'), 1.8);
    strokes(ctx, ['M0 -7 L0 -1', 'M0 7 C0 14 8 14 10 22'], 1.4);
    ctx.restore();
  }
  for (let i = 0; i < 5; i++) {
    const [x, y, a] = junk(0.1 + i * 0.17, i + 2);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    fillStroke(ctx, P('M-5 -5 L5 -5 L5 5 L-5 5 Z'), rgba('white'), 1.6);
    fillStroke(ctx, P('M-3 -4 L3 -4 L3 2 L-3 2 Z'), rgba('toneLight'), 0.8);
    ctx.restore();
  }
  for (let i = 0; i < 10; i++) {
    const a = hash(i + 700) * TAU;
    const d = r0 * 1.2 + hash(i + 701) * 120;
    const tw = 0.5 + 0.5 * Math.sin(t * 5 + i);
    sparkle(ctx, cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.7, 3 + tw * 4, i % 2 ? 'gold' : 'comicGlow');
  }
  // Героя затягивает в экран, наушники улетают следом
  ctx.save();
  ctx.translate(cx + Math.cos(t * 0.9) * 70, cy + 20 + Math.sin(t * 0.9) * 26);
  ctx.rotate(t * 1.1);
  ctx.scale(0.95, 0.95);
  drawFallingHero(ctx);
  ctx.restore();
  ctx.save();
  ctx.translate(cx - Math.cos(t * 0.9 + 0.8) * 110, cy - 10 - Math.sin(t * 1.3) * 40);
  ctx.rotate(-t * 2);
  ink(ctx, 9, rgba('paper'));
  ctx.stroke(P('M-12 6 C-14 -14 14 -14 12 6'));
  ink(ctx, 4, rgba('ink'));
  ctx.stroke(P('M-12 6 C-14 -14 14 -14 12 6'));
  for (const sx of [-12, 12]) {
    ctx.fillStyle = rgba('ink');
    ctx.beginPath();
    ctx.ellipse(sx, 8, 5, 7, 0, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

// ── 5. Прибытие ──────────────────────────────────────────────────────────

function paintArrival(ctx: Ctx, st: Stage): void {
  const lw = 1.8;
  const horizon = 150;
  const sky = ctx.createLinearGradient(0, st.t, 0, horizon);
  sky.addColorStop(0, rgba('xpBar'));
  sky.addColorStop(0.55, rgba('monitor'));
  sky.addColorStop(1, rgba('comicGlow'));
  ctx.fillStyle = sky;
  ctx.fillRect(st.l, st.t, st.r - st.l, horizon - st.t + 2);
  glow(ctx, 300, 40, 90, 'white', 0.8);
  ctx.fillStyle = rgba('white');
  ctx.beginPath();
  ctx.arc(300, 40, 14, 0, TAU);
  ctx.fill();
  // Облака
  for (let i = 0; i < 5; i++) {
    const x = st.l + (st.r - st.l) * (0.08 + hash(i + 40) * 0.84);
    const y = st.t + 14 + hash(i + 41) * 50;
    const s = 0.7 + hash(i + 42) * 0.6;
    const d = `M${x} ${y} c${-18 * s} 0 ${-20 * s} ${-14 * s} ${-6 * s} ${-14 * s} c${2 * s} ${-12 * s} ${22 * s} ${-14 * s} ${28 * s} ${-4 * s} c${10 * s} ${-8 * s} ${26 * s} ${-2 * s} ${22 * s} ${10 * s} c${10 * s} 0 ${10 * s} ${8 * s} 0 ${8 * s} Z`;
    fillStroke(ctx, new Path2D(d), rgba('white'), lw);
  }
  // Горы
  const mtn = (base: number, amp: number, seed: number, fill: PaletteKey, snow: boolean): void => {
    ctx.beginPath();
    ctx.moveTo(st.l - 10, base);
    for (let x = st.l - 10, i = 0; x <= st.r + 30; x += 22, i++)
      ctx.lineTo(x, base - amp * (0.4 + hash(i + seed) * 0.6));
    ctx.lineTo(st.r + 30, horizon + 10);
    ctx.lineTo(st.l - 10, horizon + 10);
    ctx.closePath();
    ctx.fillStyle = rgba(fill);
    ctx.fill();
    ink(ctx, lw);
    ctx.stroke();
    if (!snow) return;
    ctx.fillStyle = rgba('snow');
    for (let x = st.l - 10, i = 0; x <= st.r + 30; x += 22, i++) {
      const top = base - amp * (0.4 + hash(i + seed) * 0.6);
      if (base - top > amp * 0.75) {
        ctx.beginPath();
        ctx.moveTo(x, top);
        ctx.lineTo(x - 6, top + 9);
        ctx.lineTo(x + 6, top + 9);
        ctx.fill();
      }
    }
  };
  mtn(horizon - 4, 70, 500, 'mist', true);
  mtn(horizon + 4, 40, 520, 'stoneLight', false);
  // Птицы
  for (let i = 0; i < 5; i++) {
    const x = 120 + hash(i + 300) * 160;
    const y = 30 + hash(i + 301) * 40;
    const s = 3 + hash(i + 302) * 3;
    strokes(
      ctx,
      [
        `M${x - s} ${y - s * 0.4} Q${x - s / 2} ${y - s} ${x} ${y} Q${x + s / 2} ${y - s} ${x + s} ${y - s * 0.4}`,
      ],
      lw * 0.7,
    );
  }
  // Лес
  for (let i = 0; i < 26; i++) {
    const x = st.l + ((st.r - st.l) * i) / 25 + (hash(i + 60) - 0.5) * 8;
    const th = 22 + hash(i + 61) * 18;
    const by = horizon + 10 + hash(i + 62) * 4;
    fillStroke(
      ctx,
      new Path2D(`M${x} ${by - th} L${x - 9} ${by} L${x + 9} ${by} Z`),
      rgba(i % 2 ? 'pine' : 'pineDark'),
      lw * 0.8,
    );
    fillStroke(
      ctx,
      new Path2D(`M${x} ${by - th * 1.25} L${x - 6} ${by - th * 0.5} L${x + 6} ${by - th * 0.5} Z`),
      rgba('pineLight'),
      lw * 0.8,
    );
  }
  // Замок на дальнем холме — тот самый, из игры на мониторе
  {
    const bx = 312;
    const by = horizon + 4;
    const wall = rgba('stoneLight');
    fillStroke(
      ctx,
      P(`M${bx - 30} ${by + 14} C${bx - 20} ${by - 4} ${bx + 20} ${by - 4} ${bx + 34} ${by + 14} Z`),
      rgba('hillGrass'),
      lw,
    );
    fillStroke(
      ctx,
      P(`M${bx - 14} ${by} L${bx + 14} ${by} L${bx + 14} ${by - 14} L${bx - 14} ${by - 14} Z`),
      wall,
      lw * 0.8,
    );
    for (const tx of [bx - 18, bx + 12]) {
      fillStroke(
        ctx,
        P(`M${tx} ${by} L${tx + 7} ${by} L${tx + 7} ${by - 24} L${tx} ${by - 24} Z`),
        wall,
        lw * 0.8,
      );
      fillStroke(
        ctx,
        P(`M${tx - 2} ${by - 24} L${tx + 3.5} ${by - 33} L${tx + 9} ${by - 24} Z`),
        rgba('roof'),
        lw * 0.8,
      );
    }
    fillStroke(
      ctx,
      P(
        `M${bx - 3} ${by} L${bx + 3} ${by} L${bx + 3} ${by - 7} C${bx + 3} ${by - 10} ${bx - 3} ${by - 10} ${bx - 3} ${by - 7} Z`,
      ),
      rgba('dungeonWallDark'),
      lw * 0.6,
    );
    strokes(ctx, [`M${bx + 15.5} ${by - 33} L${bx + 15.5} ${by - 41}`], lw * 0.7);
    ctx.fillStyle = rgba('flowerRed');
    ctx.fill(P(`M${bx + 15.5} ${by - 41} L${bx + 22} ${by - 39} L${bx + 15.5} ${by - 37} Z`));
  }
  // Луг и тропа
  const meadow = ctx.createLinearGradient(0, horizon, 0, st.b);
  meadow.addColorStop(0, rgba('grassLight'));
  meadow.addColorStop(1, rgba('grass'));
  fillStroke(
    ctx,
    P(
      `M${st.l - 10} ${horizon + 12} C100 ${horizon + 4} 300 ${horizon + 18} ${st.r + 10} ${horizon + 8} L${st.r + 10} ${st.b + 10} L${st.l - 10} ${st.b + 10} Z`,
    ),
    meadow,
    lw,
  );
  fillStroke(
    ctx,
    P(
      `M230 ${horizon + 14} C220 190 120 210 120 ${st.b + 10} L190 ${st.b + 10} C190 220 240 190 244 ${horizon + 14} Z`,
    ),
    rgba('road'),
    lw,
  );
  ink(ctx, 1.2, rgba('grassDark'));
  for (let i = 0; i < 60; i++) {
    const x = st.l + hash(i + 80) * (st.r - st.l);
    const y = horizon + 22 + hash(i + 81) * (st.b - horizon - 20);
    ctx.beginPath();
    ctx.moveTo(x - 3, y);
    ctx.lineTo(x - 1, y - 5);
    ctx.moveTo(x, y);
    ctx.lineTo(x + 2, y - 6);
    ctx.stroke();
  }
  // Кусты и камни на переднем плане
  for (const [x, y, s] of [
    [st.l + 20, st.b - 18, 1.2],
    [st.r - 30, st.b - 30, 1],
    [330, horizon + 40, 0.7],
  ] as const) {
    fillStroke(
      ctx,
      new Path2D(
        `M${x - 18 * s} ${y} C${x - 22 * s} ${y - 14 * s} ${x - 8 * s} ${y - 22 * s} ${x} ${y - 16 * s} C${x + 8 * s} ${y - 24 * s} ${x + 24 * s} ${y - 12 * s} ${x + 18 * s} ${y} Z`,
      ),
      rgba('leafLight'),
      lw,
    );
    strokes(
      ctx,
      [
        `M${x - 6 * s} ${y - 8 * s} C${x - 2 * s} ${y - 12 * s} ${x + 4 * s} ${y - 12 * s} ${x + 8 * s} ${y - 8 * s}`,
      ],
      lw * 0.6,
      rgba('leaf'),
    );
  }
  for (const [x, y, s] of [
    [90, horizon + 30, 1],
    [270, st.b - 12, 1.4],
  ] as const)
    fillStroke(
      ctx,
      new Path2D(
        `M${x - 8 * s} ${y} C${x - 8 * s} ${y - 7 * s} ${x + 6 * s} ${y - 9 * s} ${x + 9 * s} ${y} Z`,
      ),
      rgba('stone'),
      lw,
    );
  // Бабочки
  for (let i = 0; i < 3; i++) {
    const x = st.l + (st.r - st.l) * (0.55 + hash(i + 400) * 0.4);
    const y = horizon + 20 + hash(i + 401) * 40;
    const c: PaletteKey = i % 2 ? 'flowerYellow' : 'flowerBlue';
    for (const sx of [-1, 1]) {
      ctx.fillStyle = rgba(c);
      ctx.beginPath();
      ctx.ellipse(x + sx * 2.6, y, 2.6, 1.8, sx * 0.5, 0, TAU);
      ctx.fill();
      ink(ctx, lw * 0.4);
      ctx.stroke();
    }
  }
  const flowers: PaletteKey[] = ['flowerYellow', 'flowerRed', 'flowerBlue', 'white'];
  for (let i = 0; i < 22; i++) {
    const x = st.l + hash(i + 90) * (st.r - st.l);
    const y = horizon + 20 + hash(i + 91) * (st.b - horizon - 24);
    ctx.fillStyle = rgba(flowers[i % flowers.length] ?? 'flowerYellow');
    ctx.beginPath();
    ctx.arc(x, y, 2.2, 0, TAU);
    ctx.fill();
  }
}

/** Нарисовать панель целиком в контекст размера w×h; t — время в секундах (для вихря). */
export function paintComicPanel(ctx: Ctx, id: PanelId, w: number, h: number, t: number): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const st = stageFor(id, w, h);
  ctx.setTransform(st.s, 0, 0, st.s, st.ox, st.oy);
  ctx.imageSmoothingEnabled = false;
  switch (id) {
    case 'room':
      paintRoom(ctx, st);
      break;
    case 'screen':
      paintScreen(ctx, st);
      break;
    case 'sleep':
      paintSleep(ctx, st);
      break;
    case 'vortex':
      paintVortex(ctx, st, t);
      break;
    case 'arrival':
      paintArrival(ctx, st);
      break;
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
