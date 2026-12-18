import { css } from '../art/palette';
import { t } from '../systems/I18n';
import { UI_FONT } from '../ui/font';

/**
 * Заглушка рекламы для обычного хостинга (без SDK): затемнение с подписью и отсчётом.
 * Без DOM (тесты) просто ждёт.
 */
export function playFakeAd(seconds: number): Promise<void> {
  if (typeof document === 'undefined') return new Promise((r) => setTimeout(r, 300));
  return new Promise((resolve) => {
    const box = document.createElement('div');
    box.style.cssText =
      `position:fixed;inset:0;z-index:20;display:flex;flex-direction:column;align-items:center;` +
      `justify-content:center;gap:14px;background:${css('uiPanel')};color:${css('uiText')};` +
      `font:16px ${UI_FONT};text-align:center;user-select:none;touch-action:none`;
    const label = document.createElement('div');
    label.textContent = t('ad.label');
    label.style.cssText = `font-size:14px;letter-spacing:3px;text-transform:uppercase;color:${css('uiTextDim')}`;
    const text = document.createElement('div');
    text.textContent = t('ad.text');
    text.style.cssText = `font-size:26px;font-weight:bold;color:${css('gold')};padding:0 24px`;
    const left = document.createElement('div');
    left.style.cssText = `font-size:15px;color:${css('uiTextDim')}`;
    box.append(label, text, left);
    document.body.append(box);
    let n = seconds;
    const tick = (): void => {
      if (n <= 0) {
        box.remove();
        resolve();
        return;
      }
      left.textContent = t('ad.left', { n });
      n--;
      setTimeout(tick, 1000);
    };
    tick();
  });
}
