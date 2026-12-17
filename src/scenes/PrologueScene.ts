import Phaser from 'phaser';
import { css } from '../art/palette';
import { getContext, type GameContext } from '../systems/context';
import { t } from '../systems/I18n';
import { UI_FONT } from '../ui/font';
import { drawRoom, type Rect } from '../ui/room';

/** Сколько длится сценка после ввода имени, мс. */
const SCENE_MS = 5200;

/** Пролог: ночь, 4:12, «ещё один уровень» — и герой засыпает. Имя задаёт меню. */
export class PrologueScene extends Phaser.Scene {
  private ctx!: GameContext;
  private gfx!: Phaser.GameObjects.Graphics;
  private screenText!: Phaser.GameObjects.Text;
  private caption!: Phaser.GameObjects.Text;
  private typed = '';
  private phase: 'scene' | 'done' = 'scene';
  private elapsed = 0;
  private screen: Rect = { x: 0, y: 0, w: 1, h: 1 };

  constructor() {
    super('Prologue');
  }

  create(): void {
    this.ctx.audio.setTrack('menu');
    this.ctx = getContext(this);
    this.phase = 'scene';
    this.elapsed = 0;
    this.gfx = this.add.graphics();
    this.screenText = this.add
      .text(0, 0, '', { fontFamily: UI_FONT, color: css('monitor'), align: 'left' })
      .setOrigin(0, 0);
    this.caption = this.add
      .text(0, 0, '', { fontFamily: UI_FONT, color: css('uiTextDim'), align: 'center' })
      .setOrigin(0.5, 1);
    this.layout();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.layout, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.layout, this);
    });
    // Пропуск сценки касанием или клавишей
    this.input.on(Phaser.Input.Events.POINTER_DOWN, () => this.skip());
    this.input.keyboard?.on('keydown', (e: KeyboardEvent) => {
      if (e.code !== 'Escape') this.skip();
    });
  }

  private layout(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    this.cameras.main.setSize(w, h);
    this.screen = drawRoom(this.gfx, w, h, false);
    const u = this.ctx.dpr * this.ctx.uiScale;
    const fs = Math.max(10, Math.round(Math.min(this.screen.h / 5, 22 * u)));
    this.screenText.setFontSize(fs).setPosition(this.screen.x + fs * 0.6, this.screen.y + fs * 0.5);
    this.screenText.setWordWrapWidth(this.screen.w - fs, true);
    this.caption.setFontSize(Math.round(14 * u)).setPosition(w / 2, h - 16 * u);
    this.render();
  }

  private skip(): void {
    if (this.phase === 'scene' && this.elapsed > 300) this.finish();
  }

  override update(_time: number, delta: number): void {
    if (this.phase !== 'scene') return;
    this.elapsed += delta;
    const line = t('prologue.typed');
    const n = Math.min(line.length, Math.floor(Math.max(0, this.elapsed - 900) / 70));
    this.typed = line.slice(0, n);
    this.render();
    if (this.elapsed >= SCENE_MS) this.finish();
  }

  private render(): void {
    // Экран гаснет: герой уснул
    const sleeping = this.elapsed > SCENE_MS - 1400;
    const cursor = Math.floor(this.elapsed / 400) % 2 === 0 ? '_' : ' ';
    this.screenText.setText(sleeping ? 'zZz' : `${t('prologue.time')}\n> ${this.typed}${cursor}`);
    this.caption.setText(t('prologue.skip'));
  }

  private finish(): void {
    if (this.phase === 'done') return;
    this.phase = 'done';
    this.cameras.main.flash(500, 255, 255, 255);
    this.time.delayedCall(450, () => {
      this.scene.start('Game');
      this.scene.launch('UI');
    });
  }
}
