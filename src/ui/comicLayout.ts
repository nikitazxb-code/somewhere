// Раскладка страниц комикса-пролога: панели — четырёхугольники со скошенными краями. Без Phaser.

export type PanelId = 'room' | 'screen' | 'sleep' | 'vortex' | 'arrival';

/** Страницы и панели на них по порядку показа. */
export const COMIC_PAGES: readonly (readonly PanelId[])[] = [
  ['room', 'screen', 'sleep'],
  ['vortex', 'arrival'],
];

export type Pt = [number, number];

export interface PanelRect {
  id: PanelId;
  /** Углы по часовой стрелке от левого верхнего. */
  pts: [Pt, Pt, Pt, Pt];
  /** Ограничивающий прямоугольник. */
  x: number;
  y: number;
  w: number;
  h: number;
}

function quad(id: PanelId, pts: [Pt, Pt, Pt, Pt]): PanelRect {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { id, pts, x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/**
 * Панели страницы внутри прямоугольника (x, y, w, h) с промежутком gap.
 * Скосы дают «манговую» динамику; на узком экране они мягче.
 */
export function layoutPage(
  page: number,
  x: number,
  y: number,
  w: number,
  h: number,
  gap: number,
): PanelRect[] {
  const ids = COMIC_PAGES[page] ?? [];
  const narrow = w < h;
  const half = gap / 2;
  if (page === 0 && w < h * 0.75) {
    // Высокий узкий экран: три полосы друг под другом с наклонными разрезами
    const [a, b, c] = ids as [PanelId, PanelId, PanelId];
    const skew = h * 0.02;
    const c1 = y + h * 0.34;
    const c2 = y + h * 0.67;
    return [
      quad(a, [
        [x, y],
        [x + w, y],
        [x + w, c1 - half - skew],
        [x, c1 - half + skew],
      ]),
      quad(b, [
        [x, c1 + half + skew],
        [x + w, c1 + half - skew],
        [x + w, c2 - half + skew],
        [x, c2 - half - skew],
      ]),
      quad(c, [
        [x, c2 + half - skew],
        [x + w, c2 + half + skew],
        [x + w, y + h],
        [x, y + h],
      ]),
    ];
  }
  if (page === 0) {
    // Широкая панель сверху, под ней две через косой разрез
    const top = y + h * (narrow ? 0.42 : 0.5);
    const skew = w * (narrow ? 0.05 : 0.07);
    const mid = x + w * 0.52;
    const [a, b, c] = ids as [PanelId, PanelId, PanelId];
    // Верхний край нижних панелей — наклонная линия, параллельная низу верхней
    const yAt = (px: number) => top + half + skew * 0.4 - (skew * 0.8 * (px - x)) / w;
    const bTop = mid + skew - half;
    const cTop = mid + skew + half;
    return [
      quad(a, [
        [x, y],
        [x + w, y],
        [x + w, top - half - skew * 0.4],
        [x, top - half + skew * 0.4],
      ]),
      quad(b, [
        [x, yAt(x)],
        [bTop, yAt(bTop)],
        [mid - skew - half, y + h],
        [x, y + h],
      ]),
      quad(c, [
        [cTop, yAt(cTop)],
        [x + w, yAt(x + w)],
        [x + w, y + h],
        [mid - skew + half, y + h],
      ]),
    ];
  }
  // Вторая страница: большая панель-вихрь и широкая панель прибытия под косым краем
  const cut = y + h * (narrow ? 0.5 : 0.58);
  const skew = h * 0.05;
  const [d, e] = ids as [PanelId, PanelId];
  return [
    quad(d, [
      [x, y],
      [x + w, y],
      [x + w, cut - half - skew],
      [x, cut - half + skew],
    ]),
    quad(e, [
      [x, cut + half + skew],
      [x + w, cut + half - skew],
      [x + w, y + h],
      [x, y + h],
    ]),
  ];
}
