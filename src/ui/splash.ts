// Экран загрузки из index.html: полоса прогресса по шагам запуска и плавное скрытие.

/** Доля загрузки 0–1; полоса только растёт. */
export function setLoading(frac: number): void {
  const el = document.getElementById('splash-fill');
  if (!el) return;
  const pct = Math.round(Math.min(1, Math.max(0, frac)) * 100);
  const cur = parseFloat(el.style.width) || 0;
  if (pct > cur) el.style.width = `${pct}%`;
}

/** Дозаполнить полосу и убрать заставку. */
export function hideSplash(): void {
  const el = document.getElementById('splash');
  if (!el) return;
  setLoading(1);
  setTimeout(() => {
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 400);
  }, 250);
}
