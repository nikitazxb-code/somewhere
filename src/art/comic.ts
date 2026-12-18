// Пузыри реплик и плашки подписей комикса-пролога. Сами панели рисует comicPanels.ts.
import type Phaser from 'phaser';
import { PALETTE } from './palette';

type G = Phaser.GameObjects.Graphics;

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
