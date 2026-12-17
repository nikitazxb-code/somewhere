import type Phaser from 'phaser';
import { PALETTE } from '../art/palette';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Комната геймера (пролог и финал): стол, монитор, спящий герой.
 * Рисуется крупными «пикселями» размера px. Возвращает экран монитора.
 */
export function drawRoom(g: Phaser.GameObjects.Graphics, w: number, h: number, morning: boolean): Rect {
  const px = Math.max(2, Math.floor(Math.min(w, h) / 90));
  const R = (x: number, y: number, ww: number, hh: number, c: number, a = 1) =>
    g.fillStyle(c, a).fillRect(Math.round(x), Math.round(y), Math.round(ww), Math.round(hh));
  g.clear();
  R(0, 0, w, h, PALETTE.room);
  const cx = w / 2;
  const floor = h * 0.72;
  R(0, floor, w, h - floor, PALETTE.roomLight);
  // Окно: ночью тёмное со звёздами, утром светлое
  const win = { x: Math.min(cx + px * 24, w - px * 26), y: h * 0.12, w: px * 22, h: px * 18 };
  R(win.x - px, win.y - px, win.w + 2 * px, win.h + 2 * px, PALETTE.woodDark);
  R(win.x, win.y, win.w, win.h, morning ? PALETTE.monitor : PALETTE.nullDark);
  R(win.x + win.w / 2 - px / 2, win.y, px, win.h, PALETTE.woodDark);
  if (!morning)
    for (const [sx, sy] of [
      [3, 4],
      [15, 3],
      [8, 12],
      [18, 13],
    ] as const)
      R(win.x + sx * px, win.y + sy * px, px, px, PALETTE.white);
  // Стол
  const desk = { x: cx - px * 30, y: floor - px * 4, w: px * 60, h: px * 3 };
  R(desk.x, desk.y, desk.w, desk.h, PALETTE.wood);
  R(desk.x, desk.y + desk.h, desk.w, px, PALETTE.woodDark);
  R(desk.x + px * 2, desk.y + desk.h, px * 2, h - desk.y, PALETTE.woodDark);
  R(desk.x + desk.w - px * 4, desk.y + desk.h, px * 2, h - desk.y, PALETTE.woodDark);
  // Монитор
  const mon = { x: cx - px * 18, y: desk.y - px * 26, w: px * 36, h: px * 22 };
  R(mon.x - px, mon.y - px, mon.w + 2 * px, mon.h + 2 * px, PALETTE.outline);
  R(cx - px * 2, mon.y + mon.h, px * 4, px * 4, PALETTE.outline);
  R(cx - px * 6, desk.y - px, px * 12, px, PALETTE.outline);
  R(mon.x, mon.y, mon.w, mon.h, PALETTE.black);
  // Свечение экрана на стол
  R(mon.x - px * 4, desk.y - px, mon.w + px * 8, px, PALETTE.monitor, 0.25);
  R(cx - px * 10, desk.y - px, px * 20, px, PALETTE.stoneDark);
  // Стул справа от стола
  const seat = desk.y + px * 9;
  R(cx + px * 31, desk.y - px * 10, px * 2, seat - desk.y + px * 10, PALETTE.woodDark);
  R(cx + px * 18, seat, px * 15, px * 2, PALETTE.wood);
  R(cx + px * 19, seat + px * 2, px * 2, h - seat, PALETTE.woodDark);
  R(cx + px * 30, seat + px * 2, px * 2, h - seat, PALETTE.woodDark);
  // Спящий герой: спина наклонена к столу, голова на руке
  R(cx + px * 21, desk.y - px * 2, px * 9, seat - desk.y + px * 2, PALETTE.tunic);
  R(cx + px * 21, desk.y - px * 2, px * 2, seat - desk.y + px * 2, PALETTE.tunicShade);
  R(cx + px * 8, desk.y - px * 2, px * 14, px * 2, PALETTE.tunic);
  R(cx + px * 7, desk.y - px * 2, px * 2, px * 2, PALETTE.skin);
  R(cx + px * 13, desk.y - px * 7, px * 8, px * 5, PALETTE.hair);
  R(cx + px * 13, desk.y - px * 3, px * 3, px, PALETTE.skin);
  R(cx + px * 14, seat - px * 2, px * 9, px * 2, PALETTE.pants);
  R(cx + px * 14, seat, px * 3, floor - seat + px * 4, PALETTE.pants);
  R(cx + px * 12, floor + px * 3, px * 5, px * 2, PALETTE.boots);
  return { x: mon.x + px * 2, y: mon.y + px * 2, w: mon.w - px * 4, h: mon.h - px * 4 };
}
