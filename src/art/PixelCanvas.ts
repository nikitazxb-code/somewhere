import { PALETTE, type PaletteKey } from './palette';

/** Буфер пикселей: рисуем ключами палитры, потом переносим на canvas. */
export class PixelCanvas {
  readonly data: (PaletteKey | null)[];

  constructor(
    readonly width: number,
    readonly height: number,
  ) {
    this.data = new Array<PaletteKey | null>(width * height).fill(null);
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  get(x: number, y: number): PaletteKey | null {
    return this.inBounds(x, y) ? (this.data[y * this.width + x] ?? null) : null;
  }

  set(x: number, y: number, c: PaletteKey | null): void {
    if (this.inBounds(x, y)) this.data[y * this.width + x] = c;
  }

  rect(x: number, y: number, w: number, h: number, c: PaletteKey): void {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, c);
  }

  /** Линия Брезенхэма. */
  line(ax: number, ay: number, bx: number, by: number, c: PaletteKey): void {
    // Целые координаты: с дробными алгоритм не дойдёт до конца
    let x0 = Math.round(ax);
    let y0 = Math.round(ay);
    const x1 = Math.round(bx);
    const y1 = Math.round(by);
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.set(x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sy;
      }
    }
  }

  /** Заполненный эллипс. */
  ellipse(cx: number, cy: number, rx: number, ry: number, c: PaletteKey | null): void {
    for (let j = Math.floor(cy - ry); j <= Math.ceil(cy + ry); j++)
      for (let i = Math.floor(cx - rx); i <= Math.ceil(cx + rx); i++) {
        const dx = (i - cx) / rx;
        const dy = (j - cy) / ry;
        if (dx * dx + dy * dy <= 1.05) this.set(i, j, c);
      }
  }

  /** Заполненный круг (дискретный, без сглаживания). */
  circle(cx: number, cy: number, r: number, c: PaletteKey | null): void {
    for (let j = Math.floor(cy - r); j <= Math.ceil(cy + r); j++)
      for (let i = Math.floor(cx - r); i <= Math.ceil(cx + r); i++) {
        const dx = i - cx;
        const dy = j - cy;
        if (dx * dx + dy * dy <= r * r + 0.25) this.set(i, j, c);
      }
  }

  /** Контур: пустые пиксели рядом с заполненными (по 4 соседям). */
  outline(c: PaletteKey = 'outline'): void {
    const marks: number[] = [];
    for (let y = 0; y < this.height; y++)
      for (let x = 0; x < this.width; x++) {
        if (this.get(x, y) !== null) continue;
        if (this.get(x - 1, y) || this.get(x + 1, y) || this.get(x, y - 1) || this.get(x, y + 1))
          marks.push(y * this.width + x);
      }
    for (const i of marks) this.data[i] = c;
  }

  /** Отражение по горизонтали (новый буфер). */
  flipped(): PixelCanvas {
    const out = new PixelCanvas(this.width, this.height);
    for (let y = 0; y < this.height; y++)
      for (let x = 0; x < this.width; x++) out.set(this.width - 1 - x, y, this.get(x, y));
    return out;
  }

  /** Перенос на 2D-контекст в позицию (ox, oy). */
  blit(ctx: CanvasRenderingContext2D, ox: number, oy: number, alpha = 1): void {
    const img = ctx.createImageData(this.width, this.height);
    for (let i = 0; i < this.data.length; i++) {
      const key = this.data[i];
      if (!key) continue;
      const rgb = PALETTE[key];
      img.data[i * 4] = (rgb >> 16) & 0xff;
      img.data[i * 4 + 1] = (rgb >> 8) & 0xff;
      img.data[i * 4 + 2] = rgb & 0xff;
      img.data[i * 4 + 3] = Math.round(alpha * 255);
    }
    ctx.putImageData(img, ox, oy);
  }
}
