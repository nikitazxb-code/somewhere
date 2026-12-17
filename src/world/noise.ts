import { Rng } from './rng';

// Сидируемый 2D симплекс-шум (по Густавсону) и фрактальная сумма октав.

const F2 = 0.5 * (Math.sqrt(3) - 1);
const G2 = (3 - Math.sqrt(3)) / 6;
const GRAD = [
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

export class SimplexNoise {
  private perm = new Uint8Array(512);
  private gx = new Float64Array(512);
  private gy = new Float64Array(512);

  constructor(seed: number) {
    const rng = new Rng(seed);
    const p = Array.from({ length: 256 }, (_, i) => i);
    // Перемешивание Фишера — Йетса сидируемым генератором
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rng.next() * (i + 1));
      const tmp = p[i] as number;
      p[i] = p[j] as number;
      p[j] = tmp;
    }
    for (let i = 0; i < 512; i++) {
      const v = p[i & 255] as number;
      this.perm[i] = v;
      const g = GRAD[v % 8] as readonly [number, number];
      this.gx[i] = g[0];
      this.gy[i] = g[1];
    }
  }

  /** Значение примерно в [-1, 1]. */
  noise(xin: number, yin: number): number {
    const s = (xin + yin) * F2;
    const i = Math.floor(xin + s);
    const j = Math.floor(yin + s);
    const t = (i + j) * G2;
    const x0 = xin - (i - t);
    const y0 = yin - (j - t);
    const i1 = x0 > y0 ? 1 : 0;
    const j1 = x0 > y0 ? 0 : 1;
    const x1 = x0 - i1 + G2;
    const y1 = y0 - j1 + G2;
    const x2 = x0 - 1 + 2 * G2;
    const y2 = y0 - 1 + 2 * G2;
    const ii = i & 255;
    const jj = j & 255;
    const perm = this.perm;
    const g0 = ii + (perm[jj] as number);
    const g1 = ii + i1 + (perm[jj + j1] as number);
    const g2 = ii + 1 + (perm[jj + 1] as number);

    let n = 0;
    let t0 = 0.5 - x0 * x0 - y0 * y0;
    if (t0 > 0) {
      t0 *= t0;
      n += t0 * t0 * ((this.gx[g0] as number) * x0 + (this.gy[g0] as number) * y0);
    }
    let t1 = 0.5 - x1 * x1 - y1 * y1;
    if (t1 > 0) {
      t1 *= t1;
      n += t1 * t1 * ((this.gx[g1] as number) * x1 + (this.gy[g1] as number) * y1);
    }
    let t2 = 0.5 - x2 * x2 - y2 * y2;
    if (t2 > 0) {
      t2 *= t2;
      n += t2 * t2 * ((this.gx[g2] as number) * x2 + (this.gy[g2] as number) * y2);
    }
    return 70 * n;
  }

  /** Сумма октав, нормированная примерно в [-1, 1]. */
  fbm(x: number, y: number, octaves: number, lacunarity = 2, gain = 0.5): number {
    let amp = 1;
    let freq = 1;
    let sum = 0;
    let norm = 0;
    for (let o = 0; o < octaves; o++) {
      sum += amp * this.noise(x * freq, y * freq);
      norm += amp;
      amp *= gain;
      freq *= lacunarity;
    }
    return sum / norm;
  }
}
