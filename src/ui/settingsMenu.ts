// Настройки по разделам: звук, экран, управление (переназначение клавиш), игра. Общие для меню и паузы.
import { assignKey, BIND_ACTIONS, defaultBindings, type BindAction } from '../input/keyBindings';
import type { GameContext } from '../systems/context';
import { getLang, LANGS, t } from '../systems/I18n';
import { applySettings, keyText } from '../systems/settings';
import { UI_SCALES, type Settings } from '../systems/save/saveFormat';
import type { MenuPanel, MenuRow } from './MenuPanel';

const VOLUME_STEP = 0.1;

export const SETTINGS_TABS = ['sound', 'screen', 'controls', 'game'] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];

export function settingValue(s: Settings, id: string): string {
  switch (id) {
    case 'music':
      return `${Math.round(s.music * 100)}%`;
    case 'sfx':
      return `${Math.round(s.sfx * 100)}%`;
    case 'ui':
      return `${Math.round(s.uiScale * 100)}%`;
    case 'hints':
      return t(s.hints ? 'settings.on' : 'settings.off');
    case 'lang':
      return t(`lang.${s.lang ?? getLang()}`);
    default:
      return '';
  }
}

/** Строки одного раздела (без вкладок и кнопки «Назад»). */
export function tabRows(
  s: Settings,
  tab: SettingsTab,
  capturing: BindAction | null,
  touch: boolean,
): MenuRow[] {
  const step = (id: string, label: string): MenuRow => ({
    kind: 'stepper',
    id,
    label: t(label),
    value: settingValue(s, id),
  });
  switch (tab) {
    case 'sound':
      return [step('music', 'settings.music'), step('sfx', 'settings.sfx')];
    case 'screen':
      return [step('ui', 'settings.ui'), step('hints', 'settings.hints')];
    case 'game':
      return [step('lang', 'settings.lang')];
    case 'controls':
      return [
        { kind: 'note', id: 'keysNote', text: t(touch ? 'settings.noKeyboard' : 'settings.keysNote') },
        ...BIND_ACTIONS.map((a): MenuRow => ({
          kind: 'bind',
          id: `bind:${a}`,
          label: t(`bind.${a}`),
          value: capturing === a ? t('settings.pressKey') : keyText(s.keys[a]),
          active: capturing === a,
        })),
        { kind: 'button', id: 'resetKeys', text: t('settings.resetKeys') },
      ];
  }
}

/** Изменить настройку на шаг. Возвращает true, если что-то поменялось. */
export function stepSetting(s: Settings, id: string, dir: -1 | 1): boolean {
  const clamp = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 10) / 10;
  switch (id) {
    case 'music': {
      const v = clamp(s.music + dir * VOLUME_STEP);
      if (v === s.music) return false;
      s.music = v;
      return true;
    }
    case 'sfx': {
      const v = clamp(s.sfx + dir * VOLUME_STEP);
      if (v === s.sfx) return false;
      s.sfx = v;
      return true;
    }
    case 'ui': {
      const i = UI_SCALES.findIndex((x) => x === s.uiScale);
      const next = UI_SCALES[Math.min(UI_SCALES.length - 1, Math.max(0, i + dir))] ?? 1;
      if (next === s.uiScale) return false;
      s.uiScale = next;
      return true;
    }
    case 'hints':
      s.hints = !s.hints;
      return true;
    case 'lang': {
      const cur = s.lang ?? getLang();
      const i = LANGS.indexOf(cur);
      s.lang = LANGS[(i + dir + LANGS.length) % LANGS.length] ?? cur;
      return true;
    }
    default:
      return false;
  }
}

export interface SettingsHooks {
  back(): void;
  /** Сменился язык: подписи всего интерфейса устарели. */
  langChanged(): void;
  /** Сменился размер интерфейса. */
  uiChanged(): void;
  /** Громкость или другая настройка без пересборки. */
  changed(): void;
}

/** Экран настроек в MenuPanel: вкладки, регуляторы и захват клавиши для переназначения. */
export class SettingsScreen {
  tab: SettingsTab = 'sound';
  /** Действие, которому ждём новую клавишу. */
  capturing: BindAction | null = null;

  constructor(
    private ctx: GameContext,
    private panel: MenuPanel,
    private hooks: SettingsHooks,
  ) {}

  private get s(): Settings {
    return this.ctx.saves.file.settings;
  }

  open(keepScroll = false): void {
    const rows: MenuRow[] = [
      {
        kind: 'tabs',
        id: 'tabs',
        active: `tab:${this.tab}`,
        tabs: SETTINGS_TABS.map((tb) => ({ id: `tab:${tb}`, text: t(`settings.tab.${tb}`) })),
      },
      ...tabRows(this.s, this.tab, this.capturing, this.ctx.input.scheme === 'touch'),
      { kind: 'button', id: 'back', text: t('menu.back'), primary: true, pinned: true },
    ];
    this.panel.open(t('settings.title'), rows, '', keepScroll);
  }

  /** Обработать выбор строки. false — id не из настроек. */
  select(id: string): boolean {
    if (id.startsWith('tab:')) {
      const tab = SETTINGS_TABS.find((x) => `tab:${x}` === id);
      if (tab && tab !== this.tab) {
        this.tab = tab;
        this.capturing = null;
        this.open();
      }
      return true;
    }
    if (id.startsWith('bind:')) {
      const a = BIND_ACTIONS.find((x) => `bind:${x}` === id) ?? null;
      this.capturing = this.capturing === a ? null : a;
      this.open(true);
      return true;
    }
    if (id === 'resetKeys') {
      Object.assign(this.s.keys, defaultBindings());
      this.capturing = null;
      this.changedKeys();
      return true;
    }
    if (id === 'back') {
      this.capturing = null;
      void this.ctx.saves.flush();
      this.hooks.back();
      return true;
    }
    return false;
  }

  step(id: string, dir: -1 | 1): void {
    if (!stepSetting(this.s, id, dir)) return;
    applySettings(this.ctx);
    if (id === 'lang') this.hooks.langChanged();
    else if (id === 'ui') this.hooks.uiChanged();
    else {
      this.panel.setValue(id, settingValue(this.s, id));
      this.hooks.changed();
    }
  }

  /** Клавиатура, пока открыт экран. true — нажатие забрано (идёт захват клавиши). */
  key(e: KeyboardEvent): boolean {
    const a = this.capturing;
    if (!a) return false;
    // Esc отменяет захват; preventDefault не вызываем
    if (e.code !== 'Escape' && !assignKey(this.s.keys, a, e.code)) return true;
    this.capturing = null;
    this.changedKeys();
    return true;
  }

  private changedKeys(): void {
    applySettings(this.ctx);
    this.open(true);
    this.hooks.changed();
  }
}
