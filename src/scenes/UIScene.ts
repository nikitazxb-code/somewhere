import Phaser from 'phaser';
import { css } from '../art/palette';
import type { InputScheme } from '../input/InputHub';
import { getContext, type GameContext } from '../systems/context';
import { DEBUG } from '../systems/debug';
import { t } from '../systems/I18n';
import { readSafeArea, type Insets } from '../ui/safeArea';
import { Minimap } from '../ui/Minimap';
import { TouchControls } from '../ui/TouchControls';
import type { GameScene } from './GameScene';

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const HINT_TIME = 7000;

/** Интерфейс поверх мира в реальных пикселях экрана: чёткий текст при любом DPR. */
export class UIScene extends Phaser.Scene {
  private ctx!: GameContext;
  private controls!: TouchControls;
  private minimap!: Minimap;
  private hint!: Phaser.GameObjects.Text;
  private toast!: Phaser.GameObjects.Text;
  private debugText: Phaser.GameObjects.Text | null = null;
  private hintTimer: Phaser.Time.TimerEvent | null = null;
  private toastTimer: Phaser.Time.TimerEvent | null = null;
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

    this.controls = new TouchControls(this, hub);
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
    const game = this.scene.get('Game') as GameScene;
    this.minimap = new Minimap(this, game.world.store, game.world.explored);
    const onTile = (tx: number, ty: number) => this.minimap.redraw(tx, ty);
    game.events.on('player-tile', onTile);
    this.minimap.redraw(game.world.playerTile.x, game.world.playerTile.y);
    const onToast = (key: string) => this.showToast(t(key));
    game.events.on('toast', onToast);

    this.layout();
    this.onScheme(hub.scheme);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.layout, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      unsub();
      game.events.off('toast', onToast);
      game.events.off('player-tile', onTile);
      this.scale.off(Phaser.Scale.Events.RESIZE, this.layout, this);
    });
  }

  private makeText(sizeCss: number): Phaser.GameObjects.Text {
    const txt = this.add.text(0, 0, '', {
      fontFamily: FONT,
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
      Math.round(this.safe.top + 64 * this.unit),
    );
    this.controls.layout(w, h, this.unit, this.safe);
  }

  private onScheme(s: InputScheme): void {
    this.controls.setVisible(s === 'touch');
    this.hint
      .setText(t(`hint.${s}`))
      .setAlpha(0.95)
      .setVisible(true);
    this.hintTimer?.remove();
    this.hintTimer = this.time.delayedCall(HINT_TIME, () => {
      this.tweens.add({ targets: this.hint, alpha: 0, duration: 600 });
    });
  }

  private showToast(text: string): void {
    this.toast.setText(text).setVisible(true).setAlpha(1);
    this.toastTimer?.remove();
    this.toastTimer = this.time.delayedCall(1400, () => this.toast.setVisible(false));
  }

  private onDown(p: Phaser.Input.Pointer): void {
    const hub = this.ctx.input;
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
    if (p.wasTouch) {
      this.controls.handleUp(p);
      return;
    }
    if (!p.leftButtonDown()) this.ctx.input.mouseHeld = false;
  }

  override update(_time: number, delta: number): void {
    this.controls.update();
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
            `${t('debug.chunks')}: ${game.getLoadedChunkCount()} / ${game.world.store.size}  seed ${this.ctx.seed}`,
        );
      }
    }
  }
}
