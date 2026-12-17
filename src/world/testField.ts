import { TileId } from '../art/tiles';
import { randomAt } from './rng';

// Временная поляна этапа 1. На этапе 2 её заменит генерация мира чанками.

export const EMPTY = -1;

export interface FieldData {
  width: number;
  height: number;
  ground: number[][];
  objects: number[][];
  spawn: { x: number; y: number };
}

export function generateTestField(seed: number, width = 64, height = 64): FieldData {
  const spawn = { x: Math.floor(width / 2), y: Math.floor(height / 2) - 4 };
  const pond = { x: Math.floor(width * 0.7), y: Math.floor(height * 0.65), r: 6 };
  const pathY = Math.floor(height / 2);
  const ground: number[][] = [];
  const objects: number[][] = [];

  for (let y = 0; y < height; y++) {
    const g: number[] = [];
    const o: number[] = [];
    for (let x = 0; x < width; x++) {
      const r = randomAt(seed, x, y, 1);
      let tile: number = r < 0.08 ? TileId.grassFlowers : r < 0.3 ? TileId.grass2 : TileId.grass;
      let obj: number = EMPTY;

      const pd = Math.hypot(x - pond.x, y - pond.y);
      const onPath = Math.abs(y - pathY) <= 0 && x > 2 && x < width - 3;
      if (pd <= pond.r) tile = TileId.water;
      else if (pd <= pond.r + 1.5) tile = TileId.sand;
      else if (onPath) tile = TileId.dirt;

      const border = x < 2 || y < 2 || x >= width - 2 || y >= height - 2;
      const nearSpawn = Math.hypot(x - spawn.x, y - spawn.y) < 6;
      if (border) obj = TileId.tree;
      else if (tile !== TileId.water && tile !== TileId.dirt && pd > pond.r + 2 && !nearSpawn) {
        const d = randomAt(seed, x, y, 2);
        if (d < 0.07) obj = TileId.tree;
        else if (d < 0.08) obj = TileId.rock;
        else if (d < 0.11) obj = TileId.bush;
      }
      g.push(tile);
      o.push(obj);
    }
    ground.push(g);
    objects.push(o);
  }
  return { width, height, ground, objects, spawn };
}
