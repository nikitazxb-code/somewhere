import Phaser from 'phaser';
import { css } from '../art/palette';
import type { InputScheme } from '../input/InputHub';
import { getContext, type GameContext } from '../systems/context';
import { DEBUG } from '../systems/debug';
import { t } from '../systems/I18n';
import { DeathPanel } from '../ui/DeathPanel';
import { UI_FONT } from '../ui/font';
import { Hud } from '../ui/Hud';
import { readSafeArea, type Insets } from '../ui/safeArea';
import { Minimap } from '../ui/Minimap';
import { TouchControls } from '../ui/TouchControls';
import type { GameScene } from './GameScene';

const HINT_TIME = 7000;
/** Сколько живёт строка ленты сообщений, мс, и сколько строк видно. */
const FEED_TIME = 2200;
const FEED_LINES = 4;

/** Интерфейс поверх мира в реальных пикселях экрана: чёткий текст при любом DPR. */
export class UIScene extends Phaser.Scene {
  private ctx!: GameContext;
  private controls!: TouchControls;
  private minimap!: Minimap;
  private hint!: Phaser.GameObjects.Text;
  private toast!: Phaser.GameObjects.Text;
  private debugText: Phaser.GameObjects.Text | null = null;
  private hintTimer: Phaser.Time.TimerEvent | null = null;
  private feed: { text: string; until: number }[] = [];
  private hud!: Hud;
  private death!: DeathPanel;
  private game2!: GameScene;
  private debugAcc = 0;
  private unit = 1;
  private safe: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

  constructor() {
    super('UI');
  }

  create(): void {
    this.ctx = getContext(this);
    const hub = this.ctx.input;
    this.input.addPointer(2);

    const game = this.scene.get('Game') as GameScene;
    this.game2 = game;
    this.controls = new TouchControls(this, hub);
    this.hud = new Hud(this, game.hero);
    this.death = new DeathPanel(this);
    this.hint = this.makeText(14).setOrigin(0.5, 0).setAlpha(0.95);
    this.toast = this.makeText(15).setOrigin(0.5, 0.5).setVisible(false);
    if (DEBUG) this.debugText = this.makeText(12).setOrigin(0, 0).setColor(css('uiAccent'));

    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.onDown, this);
    this.input.on(Phaser.Input.Events.POINTER_MOVE, this.onMove, this);
    this.input.on(Phaser.Input.Events.POINTER_UP, this.onUp, this);
    this.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onUp, this);
    this.input.on(Phaser.Input.Events.GAME_OUT, () => {
      hub.mouseHeld = false;
    });

    const unsub = hub.schemeChanged.on((s) => this.onScheme(s));
    this.minimap = new Minimap(this, game.world.store, game.world.explored);
    const onTile = (tx: number, ty: number) => this.minimap.redraw(tx, ty);
    game.events.on('player-tile', onTile);
    this.minimap.redraw(game.world.playerTile.x, game.world.playerTile.y);
    const onToast = (text: string) => this.pushFeed(text);
    game.events.on('toast', onToast);
    const onDied = () => {
      this.controls.setVisible(false);
      this.death.setVisible(true);
    };
    const onRespawned = () => {
      this.death.setVisible(false);
      this.controls.setVisible(this.ctx.input.scheme === 'touch');
    };
    game.events.on('player-died', onDied);
    game.events.on('player-respawned', onRespawned);
    // Клавиатура на экране смерти: Enter, Пробел или E — очнуться у костра
    this.input.keyboard?.on('keydown', (e: KeyboardEvent) => {
      if (this.death.visible && (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyE'))
        this.choose('campfire');
    });

    this.layout();
    this.onScheme(hub.scheme);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.layout, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      unsub();
      game.events.off('toast', onToast);
      game.events.off('player-died', onDied);
      game.events.off('player-respawned', onRespawned);
      game.events.off('player-tile', onTile);
      this.scale.off(Phaser.Scale.Events.RESIZE, this.layout, this);
    });
  }

  private makeText(sizeCss: number): Phaser.GameObjects.Text {
    const txt = this.add.text(0, 0, '', {
      fontFamily: UI_FONT,
      color: css('uiText'),
      stroke: css('outline'),
      align: 'center',
    });
    txt.setData('sizeCss', sizeCss).setDepth(20);
    return txt;
  }

  private styleText(txt: Phaser.GameObjects.Text, wrapCss: number): void {
    const u = this.unit;
    const size = Math.round((txt.getData('sizeCss') as number) * u);
    txt.setFontSize(size);
    txt.setStroke(css('outline'), Math.max(2, Math.round(size * 0.22)));
    txt.setWordWrapWidth(wrapCss * u, true);
  }

  /** Раскладка под текущий размер и безопасные зоны. Состояние не сбрасывается. */
  private layout(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    this.cameras.main.setSize(w, h);
    this.unit = this.ctx.dpr * this.ctx.uiScale;
    const safeCss = readSafeArea();
    const d = this.ctx.dpr;
    this.safe = {
      top: safeCss.top * d,
      right: safeCss.right * d,
      bottom: safeCss.bottom * d,
      left: safeCss.left * d,
    };

    const u = this.unit;
    const mm = this.minimap.layout(w, u, this.safe.top, this.safe.right);
    const maxWrapCss = Math.min(560, w / u - 32);
    for (const txt of [this.toast, this.debugText]) if (txt) this.styleText(txt, maxWrapCss);
    // Подсказка сверху по центру, если помещается между краем и мини-картой, иначе под ней
    const sideCss = (w - mm.x) / u + 8;
    const centerWrap = Math.min(560, w / u - 2 * sideCss);
    if (centerWrap >= 220) {
      this.styleText(this.hint, centerWrap);
      this.hint.setPosition(Math.round(w / 2), Math.round(this.safe.top + 12 * u));
    } else {
      this.styleText(this.hint, maxWrapCss);
      this.hint.setPosition(Math.round(w / 2), Math.round(mm.y + mm.size + 12 * u));
    }
    this.toast.setPosition(Math.round(w / 2), Math.round(h * 0.3));
    this.debugText?.setPosition(
      Math.round(this.safe.left + 8 * this.unit),
      Math.round(this.hud.bottom + 8 * this.unit),
    );
    this.controls.layout(w, h, this.unit, this.safe);
    this.hud.layout(this.unit, this.safe);
    this.death.layout(w, h, this.unit);
  }

  private onScheme(s: InputScheme): void {
    this.controls.setVisible(s === 'touch' && !this.death.visible);
    this.hint
      .setText(t(`hint.${s}`))
      .setAlpha(0.95)
      .setVisible(true);
    this.hintTimer?.remove();
    this.hintTimer = this.time.delayedCall(HINT_TIME, () => {
      this.tweens.add({ targets: this.hint, alpha: 0, duration: 600 });
    });
  }

  /** Лента сообщений: новые строки снизу, старые исчезают сами. */
  private pushFeed(text: string): void {
    this.feed.push({ text, until: this.time.now + FEED_TIME });
    while (this.feed.length > FEED_LINES) this.feed.shift();
    this.renderFeed();
  }

  private renderFeed(): void {
    const now = this.time.now;
    const before = this.feed.length;
    this.feed = this.feed.filter((l) => l.until > now);
    if (before !== this.feed.length || this.toast.text !== this.feed.map((l) => l.text).join('\n'))
      this.toast.setText(this.feed.map((l) => l.text).join('\n'));
    this.toast.setVisible(this.feed.length > 0);
  }

  private choose(choice: 'campfire' | 'here'): void {
    if (!this.death.visible) return;
    if (choice === 'campfire') {
      this.game2.respawn(false);
      return;
    }
    // Возрождение на месте: только после досмотренной рекламы
    this.death.setBusy(true);
    void this.ctx.platform.showRewarded().then((ok) => {
      if (ok) this.game2.respawn(true);
      else this.death.setBusy(false);
    });
  }

  private onDown(p: Phaser.Input.Pointer): void {
    const hub = this.ctx.input;
    if (this.death.visible) {
      hub.setScheme(p.wasTouch ? 'touch' : 'mouse');
      this.death.down(p.x, p.y);
      return;
    }
    if (p.wasTouch) {
      hub.setScheme('touch');
      this.controls.handleDown(p);
      return;
    }
    hub.setScheme('mouse');
    hub.mouseScreen = { x: p.x, y: p.y };
    if (p.rightButtonDown()) {
      hub.aimScreen = { x: p.x, y: p.y };
      hub.press('dodge');
    } else if (p.leftButtonDown()) {
      hub.mouseHeld = true;
      hub.clickScreen = { x: p.x, y: p.y };
    }
  }

  private onMove(p: Phaser.Input.Pointer): void {
    const hub = this.ctx.input;
    if (p.wasTouch) {
      this.controls.handleMove(p);
      return;
    }
    hub.mouseScreen = { x: p.x, y: p.y };
    hub.aimScreen = { x: p.x, y: p.y };
  }

  private onUp(p: Phaser.Input.Pointer): void {
    if (this.death.visible) {
      const c = this.death.up(p.x, p.y);
      if (c) this.choose(c);
      this.ctx.input.mouseHeld = false;
      return;
    }
    if (p.wasTouch) {
      this.controls.handleUp(p);
      return;
    }
    if (!p.leftButtonDown()) this.ctx.input.mouseHeld = false;
  }

  override update(_time: number, delta: number): void {
    this.controls.update();
    this.hud.update();
    if (this.feed.length) this.renderFeed();
    if (this.debugText) {
      this.debugAcc += delta;
      if (this.debugAcc >= 250) {
        this.debugAcc = 0;
        const game = this.scene.get('Game') as GameScene;
        const tile = game.getPlayerTile();
        this.debugText.setText(
          `${t('debug.fps')}: ${Math.round(this.game.loop.actualFps)}\n` +
            `${t('debug.pos')}: ${tile.x}, ${tile.y}\n` +
            `${t('debug.scheme')}: ${this.ctx.input.scheme}  dpr ${this.ctx.dpr}\n` +
            `${t('debug.chunks')}: ${game.getLoadedChunkCount()} / ${game.world.store.size}  seed ${this.ctx.seed}\n` +
            `${t('debug.mobs')}: ${game.debugInfo().mobs}  ${t('debug.god')}: ${game.debugInfo().god ? '+' : '-'}`,
        );
      }
    }
  }
}
