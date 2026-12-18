// Межстраничная реклама: только в естественных паузах, не сразу после старта и с интервалом.
// Игра полностью проходима без рекламы: показ не ждут и ничего не отнимают.

/** Не раньше чем через столько секунд после старта игры. */
export const AD_START_DELAY = 180;
/** Не чаще одного показа за столько секунд. */
export const AD_INTERVAL = 180;

export class AdPacer {
  private last = -Infinity;

  constructor(private startedAt: number) {}

  /** Можно ли показать рекламу сейчас (время в секундах). */
  canShow(now: number, inCombat: boolean): boolean {
    if (inCombat) return false;
    if (now - this.startedAt < AD_START_DELAY) return false;
    return now - this.last >= AD_INTERVAL;
  }

  /** Показ состоялся (или был запрошен). */
  shown(now: number): void {
    this.last = now;
  }
}

// Награды за рекламу по желанию игрока (rewarded). Без них игра проходится так же.

/** Рекламщик платит не чаще раза в столько секунд. */
export const AD_GOLD_COOLDOWN = 90;

/** Золото от рекламщика: растёт с уровнем, чтобы оставаться заметным. */
export function adGoldReward(level: number): number {
  return 20 + 15 * Math.max(1, Math.floor(level));
}

/** Благословение костра за рекламу: урон и броня на время. */
export const AD_BLESSING = { id: 'ad_blessing', damage: 6, armor: 4, duration: 180 } as const;
