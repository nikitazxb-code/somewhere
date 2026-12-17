// Сутки и погода: чистые функции от игрового времени (секунды) и seed.
import { hashCoords } from '../world/rng';

/** Игровые сутки длятся 9 минут. */
export const DAY_SECONDS = 540;
/** Игра начинается утром. */
export const START_HOUR = 8;
/** Погода меняется каждые 6 игровых часов. */
const WEATHER_HOURS = 6;

export type DayPhase = 'day' | 'evening' | 'night';
export type Weather = 'clear' | 'rain' | 'fog';

function totalHours(t: number): number {
  return START_HOUR + (t / DAY_SECONDS) * 24;
}

/** Час суток 0–24 (дробный). */
export function hourAt(t: number): number {
  return totalHours(t) % 24;
}

export function dayIndex(t: number): number {
  return Math.floor(totalHours(t) / 24);
}

/** День на улице, вечер в трактире, ночью по домам. */
export function phaseAt(hour: number): DayPhase {
  if (hour >= 7 && hour < 18) return 'day';
  if (hour >= 18 && hour < 22) return 'evening';
  return 'night';
}

function smooth(a: number, b: number, x: number): number {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
}

/** Темнота 0 (день) – 1 (глубокая ночь): закат 18–21, рассвет 5–7. */
export function darkness(hour: number): number {
  if (hour >= 7 && hour < 18) return 0;
  if (hour >= 18) return smooth(18, 21, hour);
  if (hour < 5) return 1;
  return 1 - smooth(5, 7, hour);
}

/** Ночь опаснее: чаще появляются мобы. */
export function spawnMultiplier(hour: number): number {
  return 1 + darkness(hour) * 0.5;
}

/** Погода детерминирована seed и временем; первые часы всегда ясно. */
export function weatherAt(seed: number, t: number): Weather {
  const block = Math.floor(totalHours(t) / WEATHER_HOURS);
  if (block < 2) return 'clear';
  const r = hashCoords(seed, block, 0, 0x3ea7) % 100;
  if (r < 58) return 'clear';
  if (r < 82) return 'rain';
  return 'fog';
}
