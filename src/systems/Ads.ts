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
