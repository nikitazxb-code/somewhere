// Дороги между деревнями: A* по грубой сетке и растеризация в тайлы. Чистые функции.

/** Шаг грубой сетки дорог в тайлах. */
export const ROAD_STEP = 4;

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Стоимость прохода узла сетки (Infinity — нельзя). Аргументы — тайл центра узла. */
export type CostFn = (tx: number, ty: number) => number;

/** Двоичная куча по приоритету для A*. */
class Heap {
  private items: number[] = [];
  private prio: number[] = [];

  get size(): number {
    return this.items.length;
  }

  push(item: number, p: number): void {
    const a = this.items;
    const q = this.prio;
    a.push(item);
    q.push(p);
    let i = a.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if ((q[parent] as number) <= p) break;
      a[i] = a[parent] as number;
      q[i] = q[parent] as number;
      i = parent;
    }
    a[i] = item;
    q[i] = p;
  }

  pop(): number {
    const a = this.items;
    const q = this.prio;
    const top = a[0] as number;
    const lastI = a.pop() as number;
    const lastP = q.pop() as number;
    if (a.length > 0) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        let mp = lastP;
        if (l < a.length && (q[l] as number) < mp) {
          m = l;
          mp = q[l] as number;
        }
        if (r < a.length && (q[r] as number) < mp) m = r;
        if (m === i) break;
        a[i] = a[m] as number;
        q[i] = q[m] as number;
        i = m;
      }
      a[i] = lastI;
      q[i] = lastP;
    }
    return top;
  }
}

/**
 * Путь A* между тайлами from и to по узлам сетки с шагом ROAD_STEP внутри box.
 * Возвращает центры узлов (тайлы) или null, если пути нет.
 */
export function findRoad(
  from: { x: number; y: number },
  to: { x: number; y: number },
  box: Box,
  cost: CostFn,
  step = ROAD_STEP,
): { x: number; y: number }[] | null {
  const S = step;
  const gx0 = Math.floor(box.x0 / S);
  const gy0 = Math.floor(box.y0 / S);
  const gw = Math.floor(box.x1 / S) - gx0 + 1;
  const gh = Math.floor(box.y1 / S) - gy0 + 1;
  const n = gw * gh;
  const g = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const costCache = new Float64Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const node = (p: { x: number; y: number }) =>
    (Math.floor(p.y / S) - gy0) * gw + (Math.floor(p.x / S) - gx0);
  const start = node(from);
  const goal = node(to);
  if (start < 0 || start >= n || goal < 0 || goal >= n) return null;
  const goalX = goal % gw;
  const goalY = (goal / gw) | 0;
  const center = (i: number) => ({
    x: (gx0 + (i % gw)) * S + (S >> 1),
    y: (gy0 + ((i / gw) | 0)) * S + (S >> 1),
  });
  const nodeCost = (i: number): number => {
    let c = costCache[i] as number;
    if (c < 0) {
      const p = center(i);
      c = cost(p.x, p.y);
      costCache[i] = c;
    }
    return c;
  };
  const heap = new Heap();
  g[start] = 0;
  heap.push(start, 0);
  const DIRS = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, Math.SQRT2],
    [1, -1, Math.SQRT2],
    [-1, 1, Math.SQRT2],
    [-1, -1, Math.SQRT2],
  ] as const;
  while (heap.size > 0) {
    const cur = heap.pop();
    if (closed[cur]) continue;
    if (cur === goal) break;
    closed[cur] = 1;
    const cx = cur % gw;
    const cy = (cur / gw) | 0;
    for (const [dx, dy, len] of DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
      const ni = ny * gw + nx;
      if (closed[ni]) continue;
      const c = ni === goal ? 1 : nodeCost(ni);
      if (!Number.isFinite(c)) continue;
      // По диагонали не срезаем угол непроходимой клетки
      if (dx !== 0 && dy !== 0) {
        const side1 = cy * gw + nx;
        const side2 = ny * gw + cx;
        if (!Number.isFinite(nodeCost(side1)) || !Number.isFinite(nodeCost(side2))) continue;
      }
      const ng = (g[cur] as number) + len * c;
      if (ng < (g[ni] as number)) {
        g[ni] = ng;
        prev[ni] = cur;
        // Эвристика: евклидово расстояние при минимальной стоимости 1
        heap.push(ni, ng + Math.hypot(goalX - nx, goalY - ny));
      }
    }
  }
  if (!Number.isFinite(g[goal] as number)) return null;
  const out: { x: number; y: number }[] = [];
  for (let i = goal; i !== -1; i = prev[i] as number) out.push(center(i));
  out.reverse();
  return out;
}

/** Растеризация ломаной кистью 2×2: тайлы дороги (без повторов). */
export function rasterizeRoad(points: { x: number; y: number }[]): { x: number; y: number }[] {
  const seen = new Set<number>();
  const out: { x: number; y: number }[] = [];
  const put = (x: number, y: number) => {
    const k = y * 65536 + x;
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ x, y });
  };
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as { x: number; y: number };
    const b = points[i] as { x: number; y: number };
    let x = a.x;
    let y = a.y;
    const dx = Math.abs(b.x - x);
    const dy = -Math.abs(b.y - y);
    const sx = x < b.x ? 1 : -1;
    const sy = y < b.y ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      put(x, y);
      put(x + 1, y);
      put(x, y + 1);
      put(x + 1, y + 1);
      if (x === b.x && y === b.y) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y += sy;
      }
    }
  }
  return out;
}
