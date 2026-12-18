// Раскладка окна героя и сумки: чистая функция, все размеры в реальных пикселях.
// Ландшафт: снаряжение слева, герой со статами в центре, сумка справа.
// Портрет: герой в центре со слотами по бокам, ниже фильтры, сумка и описание.
import type { Insets } from './safeArea';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Фильтры сумки по порядку вкладок. */
export const BAG_FILTERS = ['all', 'weapon', 'armor', 'consumable', 'other'] as const;
export type BagFilter = (typeof BAG_FILTERS)[number];

export interface InventoryLayout {
  portrait: boolean;
  panel: Rect;
  close: Rect;
  /** Точка заголовка (левый край, середина шапки). */
  titleX: number;
  titleY: number;
  /** Правый край места под золото в шапке (левее кнопки закрытия). */
  goldX: number;
  /** Слоты в порядке EQUIP_SLOTS. */
  slots: Rect[];
  /** Ширина подписи справа от слота (ландшафт); 0 — подписей нет. */
  slotLabelW: number;
  /** Место для фигуры героя. */
  doll: Rect;
  /** Четыре плашки статов: атака, защита, здоровье, скорость. */
  stats: Rect[];
  /** Подписи колонок (ландшафт): снаряжение, герой, сумка. */
  captions: { x: number; y: number }[];
  tabs: Rect[];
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
const SLOT_MIN = 44;
/** Слоты в ландшафте крупнее: колонка снаряжения высокая. */
const SLOT_WIDE = 64;
const GAP = 6;
const TAB = 44;
const CELL_MIN = 44;
const CELL_MAX = 58;
const CAPTION = 20;
const STAT_H = 28;
const DETAILS_H = 112;
const DETAILS_MIN = 118;
const DETAILS_MAX = 200;
const DOLL_MIN = 110;
const MAX_W = 960;
const MAX_H = 640;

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

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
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
  const portrait = pw < 640 || pw < ph;
  const R = (x: number, y: number, rw: number, rh: number): Rect => ({
    x: Math.round(x * u),
    y: Math.round(y * u),
    w: Math.round(rw * u),
    h: Math.round(rh * u),
  });

  const top = py + HEADER;
  const bottom = py + ph - PAD;
  const slots: Rect[] = [];
  const stats: Rect[] = [];
  const captions: { x: number; y: number }[] = [];
  const tabs: Rect[] = [];
  let slotLabelW = 0;
  let doll: Rect;
  let details: Rect;
  let gx: number;
  let gy: number;
  let gw: number;
  let gh: number;

  /** Статы 2×2 под фигурой. */
  const statGrid = (x: number, y: number, sw: number): void => {
    const cw = (sw - GAP) / 2;
    for (let i = 0; i < 4; i++)
      stats.push(R(x + (i % 2) * (cw + GAP), y + Math.floor(i / 2) * (STAT_H + 4), cw, STAT_H));
  };
  const tabRow = (x: number, y: number, tw: number): void => {
    const n = BAG_FILTERS.length;
    const cw = Math.min(72, (tw - (n - 1) * GAP) / n);
    for (let i = 0; i < n; i++) tabs.push(R(x + i * (cw + GAP), y, cw, TAB));
  };

  if (portrait) {
    // Герой по центру, броня слева, оружие и щит справа
    const slot = clamp((pw - 2 * PAD - 150) / 2 - 8, SLOT_MIN, SLOT);
    const block = 3 * slot + 2 * GAP;
    const lx = px + PAD;
    const rx = px + pw - PAD - slot;
    const order = [
      [rx, top],
      [lx, top],
      [lx, top + slot + GAP],
      [lx, top + 2 * (slot + GAP)],
      [rx, top + slot + GAP],
    ] as const;
    for (const [sx, sy] of order) slots.push(R(sx, sy, slot, slot));
    const mx = lx + slot + 8;
    const mw = rx - 8 - mx;
    const statsH = 2 * STAT_H + 4;
    doll = R(mx, top, mw, block - statsH - GAP);
    statGrid(mx, top + block - statsH, mw);
    const ty = top + block + 8;
    tabRow(px + PAD, ty, pw - 2 * PAD);
    gx = px + PAD;
    gy = ty + TAB + 8;
    gw = pw - 2 * PAD;
    details = R(px + PAD, bottom - DETAILS_H, pw - 2 * PAD, DETAILS_H);
    gh = bottom - DETAILS_H - 8 - gy;
  } else {
    const avail = bottom - top - CAPTION;
    const y0 = top + CAPTION;
    // Левая колонка: слоты с подписями
    const leftW = clamp(pw * 0.26, 170, 240);
    const slot = clamp((avail - 4 * GAP) / 5, SLOT_MIN, SLOT_WIDE);
    const lx = px + PAD;
    for (let i = 0; i < 5; i++) slots.push(R(lx, y0 + i * (slot + GAP), slot, slot));
    slotLabelW = Math.round((leftW - slot - 8) * u);
    // Центр: герой, статы, описание выбранного
    const cx = lx + leftW + 14;
    const cw = clamp(pw * 0.27, 190, 250);
    const statsH = 2 * STAT_H + 4;
    const detH = clamp(avail - statsH - DOLL_MIN - 2 * GAP, DETAILS_MIN, DETAILS_MAX);
    const dollH = avail - statsH - detH - 2 * GAP;
    doll = R(cx, y0, cw, dollH);
    statGrid(cx, y0 + dollH + GAP, cw);
    details = R(cx, bottom - detH, cw, detH);
    // Правая колонка: вкладки и сетка
    const rx = cx + cw + 14;
    const rw = px + pw - PAD - rx;
    tabRow(rx, y0, rw);
    gx = rx;
    gy = y0 + TAB + 8;
    gw = rw;
    gh = bottom - gy;
    for (const x of [lx, cx, rx])
      captions.push({ x: Math.round(x * u), y: Math.round((top + CAPTION / 2 - 2) * u) });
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

  const close = R(px + pw - BTN - 4, py + 4, BTN, BTN);
  return {
    portrait,
    panel: R(px, py, pw, ph),
    close,
    titleX: Math.round((px + PAD) * u),
    titleY: Math.round((py + HEADER / 2) * u),
    goldX: close.x - Math.round(12 * u),
    slots,
    slotLabelW,
    doll,
    stats,
    captions,
    tabs,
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
