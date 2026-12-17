// Раскладка окна сумки: чистая функция, все размеры в реальных пикселях.
import type { Insets } from './safeArea';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface InventoryLayout {
  /** Портрет: слоты в ряд над сеткой, описание снизу. Ландшафт: три колонки. */
  portrait: boolean;
  panel: Rect;
  close: Rect;
  /** Точка заголовка (левый край, середина шапки). */
  titleX: number;
  titleY: number;
  slots: Rect[];
  /** Левый верх текста статов. */
  stats: { x: number; y: number; wrap: number };
  grid: { x: number; y: number; cell: number; gap: number; cols: number; rows: number };
  details: Rect;
  /** Кнопки листания; null — всё помещается на одной странице. */
  pager: { prev: Rect; next: Rect; textX: number; textY: number } | null;
}

/** Размеры в CSS-пикселях. */
const MARGIN = 8;
const PAD = 12;
const HEADER = 56;
const BTN = 48;
const SLOT = 52;
const GAP = 6;
const CELL_MIN = 44;
const CELL_MAX = 60;
const STATS_W = 150;
const DETAILS_W = 220;
const DETAILS_H = 112;
const MAX_W = 880;
const MAX_H = 620;

/** Размер ячейки и число колонок и рядов, чтобы сетка заняла место. */
function fitGrid(w: number, h: number, count: number): { cell: number; cols: number; rows: number } {
  for (let cell = CELL_MAX; cell >= CELL_MIN; cell -= 2) {
    const cols = Math.max(1, Math.floor((w + GAP) / (cell + GAP)));
    const rows = Math.max(1, Math.floor((h + GAP) / (cell + GAP)));
    if (cols * rows >= count) return { cell, cols, rows };
  }
  return {
    cell: CELL_MIN,
    cols: Math.max(1, Math.floor((w + GAP) / (CELL_MIN + GAP))),
    rows: Math.max(1, Math.floor((h + GAP) / (CELL_MIN + GAP))),
  };
}

/**
 * w, h — экран, u — CSS-пиксель в реальных, safe — безопасные зоны в реальных пикселях,
 * count — сколько ячеек нужно показать.
 */
export function inventoryLayout(
  w: number,
  h: number,
  u: number,
  safe: Insets,
  count: number,
): InventoryLayout {
  // Всё считаем в CSS-пикселях, в конце умножаем на u
  const W = (w - safe.left - safe.right) / u;
  const H = (h - safe.top - safe.bottom) / u;
  const pw = Math.min(MAX_W, W - 2 * MARGIN);
  const ph = Math.min(MAX_H, H - 2 * MARGIN);
  const px = safe.left / u + (W - pw) / 2;
  const py = safe.top / u + (H - ph) / 2;
  const portrait = pw < 600 || pw < ph;
  const R = (x: number, y: number, rw: number, rh: number): Rect => ({
    x: Math.round(x * u),
    y: Math.round(y * u),
    w: Math.round(rw * u),
    h: Math.round(rh * u),
  });

  const top = py + HEADER;
  const slots: Rect[] = [];
  let stats: { x: number; y: number; wrap: number };
  let gx: number;
  let gy: number;
  let gw: number;
  let gh: number;
  let details: Rect;

  if (portrait) {
    for (let i = 0; i < 5; i++) slots.push(R(px + PAD + i * (SLOT + GAP), top, SLOT, SLOT));
    stats = { x: px + PAD, y: top + SLOT + 8, wrap: pw - 2 * PAD };
    gx = px + PAD;
    gy = stats.y + 44;
    gw = pw - 2 * PAD;
    gh = py + ph - PAD - DETAILS_H - 8 - gy;
    details = R(px + PAD, py + ph - PAD - DETAILS_H, pw - 2 * PAD, DETAILS_H);
  } else {
    const avail = ph - HEADER - PAD;
    const slot = Math.min(SLOT, (avail - 4 * GAP) / 5);
    for (let i = 0; i < 5; i++) slots.push(R(px + PAD, top + i * (slot + GAP), slot, slot));
    stats = { x: px + PAD + slot + 10, y: top, wrap: STATS_W - 10 };
    gx = px + PAD + slot + STATS_W + 8;
    gy = top;
    gw = pw - (gx - px) - DETAILS_W - 2 * PAD;
    gh = avail;
    details = R(px + pw - PAD - DETAILS_W, top, DETAILS_W, avail);
  }

  let g = fitGrid(gw, gh, count);
  let pager: InventoryLayout['pager'] = null;
  if (g.cols * g.rows < count) {
    // Не помещается: снизу ряд листания
    g = fitGrid(gw, gh - BTN - GAP, count);
    const py2 = gy + gh - BTN;
    pager = {
      prev: R(gx, py2, BTN, BTN),
      next: R(gx + gw - BTN, py2, BTN, BTN),
      textX: Math.round((gx + gw / 2) * u),
      textY: Math.round((py2 + BTN / 2) * u),
    };
  }

  return {
    portrait,
    panel: R(px, py, pw, ph),
    close: R(px + pw - BTN - 4, py + 4, BTN, BTN),
    titleX: Math.round((px + PAD) * u),
    titleY: Math.round((py + HEADER / 2) * u),
    slots,
    stats: { x: Math.round(stats.x * u), y: Math.round(stats.y * u), wrap: Math.round(stats.wrap * u) },
    grid: {
      x: Math.round(gx * u),
      y: Math.round(gy * u),
      cell: Math.round(g.cell * u),
      gap: Math.round(GAP * u),
      cols: g.cols,
      rows: g.rows,
    },
    details,
    pager,
  };
}

export function contains(r: Rect, x: number, y: number): boolean {
  return x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;
}

/** Прямоугольник ячейки сетки по индексу на странице. */
export function cellRect(l: InventoryLayout, i: number): Rect {
  const { x, y, cell, gap, cols } = l.grid;
  return { x: x + (i % cols) * (cell + gap), y: y + Math.floor(i / cols) * (cell + gap), w: cell, h: cell };
}
