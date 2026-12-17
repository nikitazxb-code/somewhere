import { css } from '../art/palette';
import { t } from '../systems/I18n';
import { mix32 } from '../world/rng';
import { UI_FONT } from './font';

export const NAME_MAX = 16;
const SEED_MAX = 24;

export interface NewGameOptions {
  /** Есть сохранение: предупредить, что оно будет заменено. */
  warn: boolean;
  start(name: string, seedText: string): void;
  back(): void;
}

/** Случайный seed для поля по умолчанию (не генерация мира, но без Math.random). */
export function randomSeedText(): string {
  return String(mix32(Date.now() ^ Math.floor(performance.now() * 1000)) % 1_000_000);
}

/** Форма новой игры: обычный HTML, чтобы на телефоне открылась клавиатура. Возвращает функцию удаления. */
export function showNewGameForm(o: NewGameOptions): () => void {
  const form = document.createElement('div');
  form.style.cssText =
    'position:fixed;left:50%;top:20%;transform:translateX(-50%);display:flex;flex-direction:column;' +
    `gap:10px;align-items:stretch;padding:18px;border:2px solid ${css('uiBorder')};` +
    `background:${css('uiPanel')};color:${css('uiText')};font:16px ${UI_FONT};width:280px;max-width:86vw;z-index:10`;
  const field = `font:18px ${UI_FONT};padding:10px;min-height:48px;box-sizing:border-box;border:2px solid ${css('uiBorder')};background:${css('shadow')};color:${css('uiText')}`;
  const button = (accent: boolean) =>
    `font:18px ${UI_FONT};min-height:48px;border:2px solid ${css(accent ? 'uiAccent' : 'uiBorder')};background:${css(accent ? 'uiPanelLight' : 'uiPanel')};color:${css('uiText')}`;
  const label = (text: string) => {
    const el = document.createElement('label');
    el.textContent = text;
    return el;
  };
  const name = document.createElement('input');
  name.maxLength = NAME_MAX;
  name.placeholder = t('prologue.defaultName');
  name.autocomplete = 'off';
  name.style.cssText = field;
  const seed = document.createElement('input');
  seed.maxLength = SEED_MAX;
  seed.value = randomSeedText();
  seed.autocomplete = 'off';
  seed.style.cssText = field;
  const start = document.createElement('button');
  start.textContent = t('newgame.start');
  start.style.cssText = button(true);
  const back = document.createElement('button');
  back.textContent = t('menu.back');
  back.style.cssText = button(false);
  form.append(label(t('newgame.name')), name, label(t('newgame.seed')), seed);
  if (o.warn) {
    const w = label(t('newgame.warn'));
    w.style.color = css('uiDanger');
    form.append(w);
  }
  form.append(start, back);
  const remove = () => form.remove();
  const submit = () => {
    const n = name.value.trim().slice(0, NAME_MAX) || t('prologue.defaultName');
    const s = seed.value.trim().slice(0, SEED_MAX) || randomSeedText();
    remove();
    o.start(n, s);
  };
  start.addEventListener('click', submit);
  back.addEventListener('click', () => {
    remove();
    o.back();
  });
  for (const input of [name, seed])
    input.addEventListener('keydown', (e) => {
      // Ввод не должен уходить в игру; Esc — назад
      e.stopPropagation();
      if (e.key === 'Enter') submit();
      if (e.key === 'Escape') {
        remove();
        o.back();
      }
    });
  document.body.append(form);
  name.focus();
  return remove;
}
