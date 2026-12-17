import { TILE } from '../art/tiles';

/** Желаемое число тайлов по короткой стороне экрана. */
export const TARGET_VISIBLE_TILES = 12;
/** Меньше этого по короткой стороне не показываем: иначе слишком тесно. */
export const MIN_VISIBLE_TILES = 9;

export function getDpr(): number {
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  return Math.min(Math.max(dpr, 1), 3);
}

/** Размер буфера canvas в реальных пикселях: чётный, чтобы центр был целым. */
export function canvasSize(cssW: number, cssH: number, dpr: number): { width: number; height: number } {
  const even = (v: number) => Math.max(2, Math.round(v / 2) * 2);
  return { width: even(cssW * dpr), height: even(cssH * dpr) };
}

/** Целочисленный масштаб мира под размер экрана. */
export function worldZoom(widthPx: number, heightPx: number): number {
  const short = Math.min(widthPx, heightPx);
  const wanted = Math.round(short / (TILE * TARGET_VISIBLE_TILES));
  const maxZoom = Math.floor(short / (TILE * MIN_VISIBLE_TILES));
  return Math.max(1, Math.min(wanted, maxZoom));
}

/** Округление координаты камеры до реального пикселя экрана (пиксели не «плывут»). */
export function snapToScreenPixel(v: number, zoom: number): number {
  return Math.round(v * zoom) / zoom;
}
