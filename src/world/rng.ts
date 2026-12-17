// Сидируемый PRNG. В генерации мира использовать только его, не Math.random().

/** Хеш строки в 32-битное число (FNV-1a). */
export function hashString(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Смешивание 32-битного числа (финализатор murmur3). */
export function mix32(x: number): number {
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

/** Детерминированный хеш от seed и координат: не зависит от порядка вызовов. */
export function hashCoords(seed: number, x: number, y: number, salt = 0): number {
  let h = mix32(seed ^ 0x9e3779b9);
  h = mix32(h ^ Math.imul(x | 0, 0x27d4eb2d));
  h = mix32(h ^ Math.imul(y | 0, 0x165667b1));
  h = mix32(h ^ Math.imul(salt | 0, 0x2545f491));
  return h;
}

/** Число в [0, 1) из хеша координат. */
export function randomAt(seed: number, x: number, y: number, salt = 0): number {
  return hashCoords(seed, x, y, salt) / 4294967296;
}

/** Последовательный генератор mulberry32. */
export class Rng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  /** Число в [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Целое в [min, max] включительно. */
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  float(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('Rng.pick: пустой массив');
    return items[Math.floor(this.next() * items.length)] as T;
  }
}

/** Seed из строки, введённой игроком: число берётся как есть, текст хешируется. */
export function parseSeed(input: string): number {
  const trimmed = input.trim();
  if (/^\d{1,10}$/.test(trimmed)) return Number(trimmed) >>> 0;
  return hashString(trimmed);
}
