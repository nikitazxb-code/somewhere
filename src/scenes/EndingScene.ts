import Phaser from 'phaser';
import { css, PALETTE } from '../art/palette';
import { getContext, type GameContext } from '../systems/context';
import { t } from '../systems/I18n';
import { UI_FONT } from '../ui/font';
import { contains, type Rect } from '../ui/inventoryLayout';
import { drawRoom } from '../ui/room';
import type { GameScene } from './GameScene';

/** Длительность пробуждения и титров, мс. */
const WAKE_MS = 4200;
const CREDITS_MS = 9000;

type Phase = 'wake' | 'credits' | 'end';

/** Финал: герой просыпается за компьютером, титры, «Это конец истории». */
export class EndingScene extends Phaser.Scene {
  private ctx!: GameContext;
  private gfx!: Phaser.GameObjects.Graphics;
  private screenText!: Phaser.GameObjects.Text;
  private big!: Phaser.GameObjects.Text;
  private small!: Phaser.GameObjects.Text;
  private btnText!: Phaser.GameObjects.Text;
  private phase: Phase = 'wake';
  private elapsed = 0;
  private btn: Rect = { x: 0, y: 0, w: 0, h: 0 };
  private held = false;

  constructor() {
    super('Ending');
  }

  create(): void {
    this.ctx = getContext(this);
    this.ctx.audio.setTrack('menu');
    this.phase = 'wake';
    this.elapsed = 0;
    this.gfx = this.add.graphics();
    const text = (align: string) =>
      this.add.text(0, 0, '', { fontFamily: UI_FONT, color: css('uiText'), stroke: css('outline'), align });
    this.screenText = text('center').setOrigin(0.5).setColor(css('black')).setStroke(css('monitor'), 0);
    this.big = text('center').setOrigin(0.5);
    this.small = text('center').setOrigin(0.5, 0).setColor(css('uiTextDim'));
    this.btnText = text('center').setOrigin(0.5);
    this.cameras.main.flash(600, 255, 255, 255);
    this.layout();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.layout, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () =>
      this.scale.off(Phaser.Scale.Events.RESIZE, this.layout, this),
    );
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => this.down(p.x, p.y));
    this.input.on(Phaser.Input.Events.POINTER_UP, (p: Phaser.Input.Pointer) => this.up(p.x, p.y));
    this.input.keyboard?.on('keydown', (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyE') this.advance();
    });
  }

  private get u(): number {
    return this.ctx.dpr * this.ctx.uiScale;
  }

  private layout(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    const u = this.u;
    this.cameras.main.setSize(w, h);
    const fit = (txt: Phaser.GameObjects.Text, css: number) => {
      const fs = Math.round(css * u);
      txt
        .setFontSize(fs)
        .setStroke(txt.style.stroke, txt === this.screenText ? 0 : Math.max(2, Math.round(fs * 0.2)));
      txt.setWordWrapWidth(Math.min(560 * u, w - 32 * u), true);
    };
    fit(this.big, 26);
    fit(this.small, 15);
    fit(this.btnText, 18);
    this.btn = {
      x: Math.round(w / 2 - 120 * u),
      y: Math.round(h * 0.68),
      w: Math.round(240 * u),
      h: Math.round(56 * u),
    };
    this.btnText.setPosition(this.btn.x + this.btn.w / 2, this.btn.y + this.btn.h / 2);
    this.render();
  }

  override update(_time: number, delta: number): void {
    this.elapsed += delta;
    if (this.phase === 'wake' && this.elapsed > WAKE_MS) this.go('credits');
    else if (this.phase === 'credits' && this.elapsed > CREDITS_MS) this.go('end');
    if (this.phase === 'credits') this.render();
  }

  private go(p: Phase): void {
    this.phase = p;
    this.elapsed = 0;
    this.cameras.main.fadeIn(500);
    this.render();
  }

  /** Касание или клавиша: пропустить к следующему экрану. */
  private advance(): void {
    if (this.phase === 'wake' && this.elapsed > 600) this.go('credits');
    else if (this.phase === 'credits' && this.elapsed > 600) this.go('end');
    else if (this.phase === 'end') this.resume();
  }

  private down(x: number, y: number): void {
    if (this.phase === 'end') {
      this.held = contains(this.btn, x, y);
      this.render();
    }
  }

  private up(x: number, y: number): void {
    if (this.phase !== 'end') {
      this.advance();
      return;
    }
    const hit = this.held && contains(this.btn, x, y);
    this.held = false;
    this.render();
    if (hit) this.resume();
  }

  /** «Играть дальше»: песочница, мир и герой на месте. */
  private resume(): void {
    const game = this.scene.get('Game') as GameScene;
    game.finishStory();
    this.scene.wake('UI');
    this.scene.resume('Game');
    this.scene.stop();
  }

  private render(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    const u = this.u;
    const g = this.gfx;
    this.screenText.setVisible(false);
    this.btnText.setVisible(false);
    if (this.phase === 'wake') {
      const scr = drawRoom(g, w, h, true);
      g.fillStyle(PALETTE.monitor, 1).fillRect(scr.x, scr.y, scr.w, scr.h);
      const fs = Math.max(10, Math.round(Math.min(scr.h / 5, 18 * u)));
      this.screenText
        .setFontSize(fs)
        .setWordWrapWidth(scr.w - fs, true)
        .setText(t('ending.continue'))
        .setPosition(scr.x + scr.w / 2, scr.y + scr.h / 2)
        .setVisible(true);
      this.big.setText(t('ending.wake', { name: this.ctx.heroName })).setPosition(w / 2, h * 0.86);
      this.small.setText('');
      return;
    }
    g.clear();
    g.fillStyle(PALETTE.room, 1).fillRect(0, 0, w, h);
    if (this.phase === 'credits') {
      // Титры медленно ползут вверх
      const k = this.elapsed / CREDITS_MS;
      this.big.setText(t('ending.creditsTitle')).setPosition(w / 2, h * (0.75 - 0.5 * k));
      this.small.setText(t('ending.credits')).setPosition(w / 2, this.big.y + this.big.height);
      return;
    }
    this.big.setText(t('ending.theEnd')).setPosition(w / 2, h * 0.36);
    this.small.setText(t('ending.sandbox')).setPosition(w / 2, h * 0.36 + this.big.height);
    const b = this.btn;
    g.fillStyle(this.held ? PALETTE.uiPanelLight : PALETTE.uiPanel, 1).fillRect(b.x, b.y, b.w, b.h);
    g.lineStyle(Math.max(2, Math.round(2 * u)), PALETTE.uiAccent, 1).strokeRect(b.x, b.y, b.w, b.h);
    this.btnText.setText(t('ending.playOn')).setVisible(true);
  }
}
