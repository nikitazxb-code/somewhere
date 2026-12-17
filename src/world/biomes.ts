export const Biome = {
  deepWater: 0,
  water: 1,
  beach: 2,
  plains: 3,
  forest: 4,
  denseForest: 5,
  swamp: 6,
  hills: 7,
  mountains: 8,
  snow: 9,
  wasteland: 10,
  river: 11,
} as const;
export type BiomeId = (typeof Biome)[keyof typeof Biome];

export const BIOME_COUNT = 12;

/** Пороговые значения высоты (h в [0, 1]). */
export const H = {
  deep: 0.3,
  sea: 0.36,
  beach: 0.385,
  hills: 0.64,
  mountains: 0.72,
  snow: 0.82,
} as const;

/** Классификация биома по высоте, влажности и температуре (все в [0, 1]). */
export function classifyBiome(h: number, moist: number, temp: number): BiomeId {
  if (h < H.deep) return Biome.deepWater;
  if (h < H.sea) return Biome.water;
  if (h < H.beach) return Biome.beach;
  if (h >= H.snow) return Biome.snow;
  if (h >= H.mountains) return temp > 0.62 ? Biome.wasteland : Biome.mountains;
  if (temp > 0.6 && moist < 0.5) return Biome.wasteland;
  if (h >= H.hills) return Biome.hills;
  if (moist > 0.58 && h < 0.5 && temp > 0.3) return Biome.swamp;
  if (moist > 0.6) return Biome.denseForest;
  if (moist > 0.46) return Biome.forest;
  return Biome.plains;
}
