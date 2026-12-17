import { CHUNK, chunkKey, inWorld, tileToChunk } from './chunk';

const BYTES = (CHUNK * CHUNK) / 8;

/** Исследованные тайлы: битовая маска по чанкам (128 байт на чанк). */
export class Explored {
  private masks = new Map<number, Uint8Array>();

  get chunkCount(): number {
    return this.masks.size;
  }

  isExplored(tx: number, ty: number): boolean {
    const m = this.masks.get(chunkKey(tileToChunk(tx), tileToChunk(ty)));
    if (!m) return false;
    const i = (ty - tileToChunk(ty) * CHUNK) * CHUNK + (tx - tileToChunk(tx) * CHUNK);
    return ((m[i >> 3] as number) & (1 << (i & 7))) !== 0;
  }

  mark(tx: number, ty: number): void {
    if (!inWorld(tx, ty)) return;
    const cx = tileToChunk(tx);
    const cy = tileToChunk(ty);
    const key = chunkKey(cx, cy);
    let m = this.masks.get(key);
    if (!m) {
      m = new Uint8Array(BYTES);
      this.masks.set(key, m);
    }
    const i = (ty - cy * CHUNK) * CHUNK + (tx - cx * CHUNK);
    m[i >> 3] = (m[i >> 3] as number) | (1 << (i & 7));
  }

  /** Открыть круг радиуса r вокруг тайла. */
  reveal(tx: number, ty: number, r: number): void {
    const r2 = r * r;
    for (let y = -r; y <= r; y++)
      for (let x = -r; x <= r; x++) if (x * x + y * y <= r2) this.mark(tx + x, ty + y);
  }

  /** Снимок для сохранения (сжимает exploredCodec). */
  entries(): [number, Uint8Array][] {
    return [...this.masks.entries()];
  }

  /** Загрузка из сохранения: маски заменяются. */
  load(entries: [number, Uint8Array][]): void {
    this.masks.clear();
    for (const [key, mask] of entries) if (mask.length === BYTES) this.masks.set(key, mask);
  }
}
