import Phaser from 'phaser';
import { css, PALETTE } from '../art/palette';
import { TileId } from '../art/tiles';
import { heroFrame, TEX } from '../art/textures';
import { getContext, type GameContext } from '../systems/context';
import { t } from '../systems/I18n';
import { UI_FONT } from '../ui/font';
import { MenuPanel } from '../ui/MenuPanel';
import { showNewGameForm } from '../ui/newGameForm';
import { readSafeArea, type Insets } from '../ui/safeArea';
import { SettingsScreen } from '../ui/settingsMenu';
import { parseSeed } from '../world/rng';

type Screen = 'main' | 'settings' | 'form';

/** Главное меню: Продолжить, Новая игра (имя, seed), Настройки. Кнопки «Выход» нет. */
export class MenuScene extends Phaser.Scene {
  private ctx!: GameContext;
  private bg!: Phaser.GameObjects.TileSprite;
  private shade!: Phaser.GameObjects.Rectangle;
  private hero!: Phaser.GameObjects.Sprite;
  private fire!: Phaser.GameObjects.Sprite;
  private title!: Phaser.GameObjects.Text;
  private panel!: MenuPanel;
  private settings!: SettingsScreen;
  private screen: Screen = 'main';
  private removeForm: (() => void) | null = null;

  constructor() {
    super('Menu');
  }

  create(): void {
    this.ctx = getContext(this);
    this.screen = 'main';
    this.bg = this.add.tileSprite(0, 0, 10, 10, TEX.tiles, TileId.grass).setOrigin(0);
    this.shade = this.add.rectangle(0, 0, 10, 10, PALETTE.fog, 0.45).setOrigin(0);
    this.fire = this.add.sprite(0, 0, TEX.campfire, 0).play('campfire');
    this.hero = this.add.sprite(0, 0, TEX.hero, heroFrame('down', 0));
    this.title = this.add
      .text(0, 0, '', {
        fontFamily: UI_FONT,
        color: css('uiAccent'),
        stroke: css('outline'),
        align: 'center',
      })
      .setOrigin(0.5);
    this.panel = new MenuPanel(
      this,
      { select: (id) => this.select(id), step: (id, d) => this.step(id, d), close: () => this.back() },
      10,
      false,
    );
    this.settings = new SettingsScreen(this.ctx, this.panel, {
      back: () => this.showMain(),
      langChanged: () => {
        this.settings.open(true);
        this.layout();
      },
      uiChanged: () => {
        this.settings.open(true);
        this.layout();
      },
      changed: () => this.events.emit('settings-changed'),
    });
    this.showMain();
    this.layout();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.layout, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.layout, this);
      this.removeForm?.();
      this.removeForm = null;
    });
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => this.panel.down(p.x, p.y));
    this.input.on(Phaser.Input.Events.POINTER_UP, (p: Phaser.Input.Pointer) => this.panel.up(p.x, p.y));
    this.input.on(Phaser.Input.Events.POINTER_MOVE, (p: Phaser.Input.Pointer) => {
      if (p.isDown) this.panel.move(p.x, p.y);
    });
    this.input.on(
      Phaser.Input.Events.POINTER_WHEEL,
      (_p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => this.panel.wheel(dy),
    );
    this.input.keyboard?.on('keydown', (e: KeyboardEvent) => {
      if (this.screen === 'settings' && this.settings.key(e)) return;
      this.panel.key(e);
    });
    // Меню интерактивно: игрок может играть
    this.ctx.platform.gameReady();
    this.ctx.audio.setTrack('menu');
  }

  private get u(): number {
    return this.ctx.dpr * this.ctx.uiScale;
  }

  private get safe(): Insets {
    const s = readSafeArea();
    const d = this.ctx.dpr;
    return { top: s.top * d, right: s.right * d, bottom: s.bottom * d, left: s.left * d };
  }

  private layout(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    const u = this.u;
    this.cameras.main.setSize(w, h);
    // Фон: трава крупными пикселями, костёр и герой внизу
    const zoom = Math.max(2, Math.round(Math.min(w, h) / 160));
    this.bg.setSize(w / zoom, h / zoom).setScale(zoom);
    this.shade.setSize(w, h);
    const by = h - this.safe.bottom - 40 * zoom;
    this.fire.setScale(zoom).setPosition(Math.round(w / 2 - 14 * zoom), Math.round(by));
    this.hero.setScale(zoom).setPosition(Math.round(w / 2 + 10 * zoom), Math.round(by));
    const fs = Math.round(30 * u);
    this.title
      .setText(t('game.title'))
      .setFontSize(fs)
      .setStroke(css('outline'), Math.max(3, Math.round(fs * 0.18)))
      .setWordWrapWidth(w - 32 * u, true)
      .setPosition(Math.round(w / 2), Math.round(this.safe.top + 24 * u + fs / 2));
    const panelTop = this.title.y + this.title.height / 2 + 4 * u;
    // В настройках длинный список: костёр и герой уступают место
    const full = this.screen === 'settings';
    this.fire.setVisible(!full);
    this.hero.setVisible(!full);
    this.panel.layout(w, full ? h : Math.min(h, by - 24 * zoom), u, { ...this.safe, top: panelTop });
  }

  private showMain(): void {
    this.screen = 'main';
    const g = this.ctx.saves.file.game;
    const rows = [
      ...(g ? [{ kind: 'button' as const, id: 'continue', text: t('menu.continue'), primary: true }] : []),
      { kind: 'button' as const, id: 'new', text: t('menu.new'), primary: !g },
      { kind: 'button' as const, id: 'settings', text: t('menu.settings') },
    ];
    const note = g ? t('menu.saveInfo', { name: g.name, n: g.hero.level, seed: g.seedText }) : '';
    this.panel.open('', rows, note);
    this.layout();
  }

  private showSettings(): void {
    this.screen = 'settings';
    this.settings.tab = 'sound';
    this.settings.open();
    this.layout();
  }

  private select(id: string): void {
    this.ctx.audio.play('click');
    if (this.screen === 'settings' && this.settings.select(id)) return;
    if (id === 'continue') this.continueGame();
    else if (id === 'new') this.openForm();
    else if (id === 'settings') this.showSettings();
  }

  private step(id: string, dir: -1 | 1): void {
    if (this.screen === 'settings') this.settings.step(id, dir);
  }

  private back(): void {
    if (this.screen === 'settings') this.settings.select('back');
    else if (this.screen !== 'main') this.showMain();
  }

  private openForm(): void {
    this.screen = 'form';
    this.panel.setVisible(false);
    this.removeForm = showNewGameForm({
      warn: this.ctx.saves.hasGame,
      start: (name, seedText) => {
        this.removeForm = null;
        this.newGame(name, seedText);
      },
      back: () => {
        this.removeForm = null;
        this.showMain();
      },
    });
  }

  private newGame(name: string, seedText: string): void {
    const ctx = this.ctx;
    ctx.heroName = name;
    ctx.seedText = seedText;
    ctx.seed = parseSeed(seedText);
    ctx.resume = null;
    ctx.saves.file.game = null;
    this.scene.start('Prologue');
  }

  private continueGame(): void {
    const g = this.ctx.saves.file.game;
    if (!g) return;
    const ctx = this.ctx;
    ctx.heroName = g.name;
    ctx.seedText = g.seedText;
    ctx.seed = g.seed;
    ctx.resume = g;
    this.scene.start('Game');
    this.scene.launch('UI');
  }
}
