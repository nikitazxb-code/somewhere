export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** Безопасные зоны телефона в CSS-пикселях (через env(safe-area-inset-*)). */
export function readSafeArea(): Insets {
  const el = document.getElementById('safe-probe');
  if (!el) return { top: 0, right: 0, bottom: 0, left: 0 };
  const s = getComputedStyle(el);
  const px = (v: string) => parseFloat(v) || 0;
  return {
    top: px(s.paddingTop),
    right: px(s.paddingRight),
    bottom: px(s.paddingBottom),
    left: px(s.paddingLeft),
  };
}
