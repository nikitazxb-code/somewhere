import Phaser from 'phaser';
import { css, PALETTE } from '../art/palette';
import { drawBubble, drawCaption } from '../art/comic';
import { comicAnchor, paintComicPanel } from '../art/comicPanels';
import { heroFrame, TEX } from '../art/textures';
import { getContext, type GameContext } from '../systems/context';
import { t } from '../systems/I18n';
import { Button } from '../ui/Button';
import { COMIC_PAGES, layoutPage, type PanelId, type PanelRect } from '../ui/comicLayout';
import { UI_FONT } from '../ui/font';
import { readSafeArea } from '../ui/safeArea';

/** Надпись на панели: плашка автора, пузырь реплики или звук-«эффект». Координаты — доли панели. */
interface Label {
  kind: 'caption' | 'bubble' | 'sfx';
  key: string;
  ax: number;
  ay: number;
  /** Ширина переноса, доля панели. */
  maxW: number;
  /** Куда смотрит хвостик пузыря (доли панели); 'hero' — на спрайт героя, 'anchor' — на точку рисунка. */
  tail?: [number, number] | 'hero' | 'anchor';
  rot?: number;
}

const LABELS: Record<PanelId, Label[]> = {
  room: [{ kind: 'caption', key: 'comic.room', ax: 0.03, ay: 0.05, maxW: 0.55 }],
  screen: [{ kind: 'bubble', key: 'comic.oneMore', ax: 0.55, ay: 0.3, maxW: 0.62, tail: 'anchor' }],
  sleep: [
    { kind: 'caption', key: 'comic.sleep', ax: 0.3, ay: 0.12, maxW: 0.6 },
    { kind: 'sfx', key: 'comic.zzz', ax: 0.8, ay: 0.36, maxW: 0.4, rot: -0.18 },
  ],
  vortex: [{ kind: 'sfx', key: 'comic.whoosh', ax: 0.5, ay: 0.83, maxW: 0.95, rot: -0.1 }],
  arrival: [
    { kind: 'caption', key: 'comic.somewhere', ax: 0.03, ay: 0.2, maxW: 0.5 },
    { kind: 'bubble', key: 'comic.where', ax: 0.56, ay: 0.42, maxW: 0.42, tail: 'hero' },
  ],
};

/** Сколько панель держится, прежде чем показать следующую, мс. */
const HOLD_MS: Record<PanelId, number> = {
  room: 2800,
  screen: 2800,
  sleep: 2600,
  vortex: 2300,
  arrival: 3600,
};
const REVEAL_MS = 280;
/** Защита от двойного касания, мс. */
const TAP_GAP = 220;

interface PanelView {
  rect: PanelRect;
  content: Phaser.GameObjects.Image;
  /** Ключ canvas-текстуры с рисунком панели. */
  texKey: string;
  mask: Phaser.GameObjects.Graphics;
  overlay: Phaser.GameObjects.Graphics | null;
  hero: Phaser.GameObjects.Image | null;
  texts: Phaser.GameObjects.Text[];
}

/** Пролог-комикс: ночь у компьютера, сон и перенос в игру. Имя героя задаёт меню. */
export class PrologueScene extends Phaser.Scene {
  private ctx!: GameContext;
  private bg!: Phaser.GameObjects.Rectangle;
  private frames!: Phaser.GameObjects.Graphics;
  private hint!: Phaser.GameObjects.Text;
  private skipBtn!: Button;
  private pressedSkip = false;
  private page = 0;
  /** Сколько панелей текущей страницы уже открыто. */
  private shown = 0;
  private views: PanelView[] = [];
  private rects: PanelRect[] = [];
  private hold = 0;
  private lastTap = 0;
  private time0 = 0;
  private turning = false;
  private done = false;
  private texSeq = 0;
  private vortexClock = 0;

  constructor() {
    super('Prologue');
  }

  create(): void {
    this.ctx = getContext(this);
    this.ctx.audio.setTrack('menu');
    this.page = 0;
    this.shown = 0;
    this.views = [];
    this.hold = 0;
    this.time0 = 0;
    this.turning = false;
    this.done = false;
    this.bg = this.add.rectangle(0, 0, 10, 10, PALETTE.paper).setOrigin(0).setDepth(0);
    this.frames = this.add.graphics().setDepth(3);
    this.hint = this.add
      .text(0, 0, '', { fontFamily: UI_FONT, color: css('tone'), align: 'center' })
      .setOrigin(0.5, 1)
      .setDepth(6);
    this.skipBtn = new Button(this, t('comic.skip'), false, 10);
    this.layout();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.layout, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.layout, this);
      this.clearViews();
    });
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => {
      this.pressedSkip = this.skipBtn.contains(p.x, p.y);
      this.skipBtn.setPressed(this.pressedSkip);
      if (!this.pressedSkip) this.advance();
    });
    this.input.on(Phaser.Input.Events.POINTER_UP, (p: Phaser.Input.Pointer) => {
      this.skipBtn.setPressed(false);
      if (this.pressedSkip && this.skipBtn.contains(p.x, p.y)) this.finish();
      this.pressedSkip = false;
    });
    // Esc пропускает сценку (без preventDefault), остальные клавиши листают
    this.input.keyboard?.on('keydown', (e: KeyboardEvent) => {
      if (e.code === 'Escape') this.finish();
      else this.advance();
    });
  }

  private get u(): number {
    return this.ctx.dpr * this.ctx.uiScale;
  }

  private layout(): void {
    const w = this.scale.width;
    const h = this.scale.height;
    const u = this.u;
    const d = this.ctx.dpr;
    const s = readSafeArea();
    const safe = { top: s.top * d, right: s.right * d, bottom: s.bottom * d, left: s.left * d };
    this.cameras.main.setSize(w, h);
    this.bg.setSize(w, h);
    const m = Math.round(Math.max(10 * u, Math.min(w, h) * 0.03));
    const hintH = Math.round(22 * u);
    const x = safe.left + m;
    const y = safe.top + m;
    const pw = w - safe.left - safe.right - m * 2;
    const ph = h - safe.top - safe.bottom - m * 2 - hintH;
    this.rects = layoutPage(this.page, x, y, pw, ph, Math.round(Math.max(6 * u, Math.min(pw, ph) * 0.025)));
    const fs = Math.round(13 * u);
    this.hint
      .setFontSize(fs)
      .setText(t('comic.tap'))
      .setPosition(Math.round(w / 2), Math.round(h - safe.bottom - m * 0.5));
    const bw = Math.round(132 * u);
    const bh = Math.round(48 * u);
    this.skipBtn.layoutRect(w - safe.right - m - bw - 6 * u, safe.top + m + 6 * u, bw, bh, u);
    this.drawFrames();
    // Пересобрать открытые панели под новый размер без анимации
    const open = this.shown;
    this.clearViews();
    for (let i = 0; i < open; i++) this.reveal(i, false);
  }

  /** Контуры всех панелей страницы, даже ещё пустых. */
  private drawFrames(): void {
    const g = this.frames;
    g.clear();
    const line = Math.max(2, Math.round(3 * this.u));
    g.lineStyle(line, PALETTE.ink, 1);
    for (const r of this.rects)
      g.strokePoints(
        r.pts.map(([px, py]) => new Phaser.Math.Vector2(px, py)),
        true,
        true,
      );
  }

  private clearViews(): void {
    for (const v of this.views) {
      v.content.destroy();
      if (this.textures.exists(v.texKey)) this.textures.remove(v.texKey);
      v.mask.destroy();
      v.overlay?.destroy();
      v.hero?.destroy();
      for (const txt of v.texts) txt.destroy();
    }
    this.views = [];
  }

  /** Показать панель i текущей страницы. */
  private reveal(i: number, animate: boolean): void {
    const r = this.rects[i];
    if (!r) return;
    const mask = this.make.graphics({}, false);
    mask.fillStyle(0xffffff, 1).fillPoints(
      r.pts.map(([px, py]) => new Phaser.Math.Vector2(px, py)),
      true,
    );
    const geo = mask.createGeometryMask();
    // Рисунок панели — canvas-текстура в пикселях экрана, без масштабирования
    const pw = Math.max(1, Math.round(r.w));
    const ph = Math.max(1, Math.round(r.h));
    const texKey = `comic-${r.id}-${this.texSeq++}`;
    const tex = this.textures.createCanvas(texKey, pw, ph);
    if (tex) {
      paintComicPanel(tex.getContext(), r.id, pw, ph, this.time0);
      tex.refresh();
    }
    const content = this.add
      .image(Math.round(r.x), Math.round(r.y), texKey)
      .setOrigin(0)
      .setDepth(1)
      .setMask(geo);
    let hero: Phaser.GameObjects.Image | null = null;
    if (r.id === 'arrival') {
      hero = this.add.image(0, 0, TEX.hero, heroFrame('down', 0)).setOrigin(0.5, 1).setDepth(2).setMask(geo);
      const k = Math.max(2, Math.floor((r.h * 0.34) / hero.height));
      hero.setScale(k).setPosition(Math.round(r.x + r.w * 0.36), Math.round(r.y + r.h * 0.9));
    }
    const view: PanelView = { rect: r, content, texKey, mask, overlay: null, hero, texts: [] };
    this.views.push(view);
    this.addLabels(view);
    if (!animate) return;
    const targets = [content, ...(hero ? [hero] : [])];
    for (const o of targets) o.setAlpha(0);
    this.tweens.add({ targets, alpha: 1, duration: REVEAL_MS });
    const pops = [view.overlay, ...view.texts].filter((o): o is NonNullable<typeof o> => o !== null);
    for (const o of pops) o.setAlpha(0);
    this.tweens.add({ targets: pops, alpha: 1, delay: REVEAL_MS * 0.7, duration: 160 });
    for (const txt of view.texts) {
      const sx = txt.scaleX;
      txt.setScale(sx * 0.6);
      this.tweens.add({
        targets: txt,
        scale: sx,
        delay: REVEAL_MS * 0.7,
        duration: 260,
        ease: 'Back.easeOut',
      });
    }
  }

  /** Плашки, пузыри и звуки поверх панели (без маски: они могут чуть выходить за край). */
  private addLabels(v: PanelView): void {
    const r = v.rect;
    const u = this.u;
    const line = Math.max(2, Math.round(2.5 * u));
    const g = this.add.graphics().setDepth(4);
    v.overlay = g;
    const params = { name: this.ctx.heroName || t('prologue.defaultName') };
    for (const l of LABELS[r.id]) {
      const sfx = l.kind === 'sfx';
      const fs = sfx
        ? Math.round(Math.max(26 * u, Math.min(r.h * 0.2, r.w * 0.16)))
        : Math.round(Math.max(13 * u, Math.min(17 * u, r.h * 0.085)));
      const txt = this.add
        .text(0, 0, t(l.key, params), {
          fontFamily: UI_FONT,
          fontStyle: sfx ? 'bold italic' : 'bold',
          color: css(sfx ? (r.id === 'vortex' ? 'caption' : 'ink') : 'ink'),
          align: 'center',
        })
        .setFontSize(fs)
        .setDepth(5)
        .setOrigin(0.5);
      txt.setWordWrapWidth(r.w * l.maxW, true);
      if (sfx) {
        txt.setStroke(css(r.id === 'vortex' ? 'ink' : 'paper'), Math.max(4, Math.round(fs * 0.16)));
        txt.setRotation(l.rot ?? 0).setPosition(Math.round(r.x + r.w * l.ax), Math.round(r.y + r.h * l.ay));
      } else if (l.kind === 'caption') {
        const pad = Math.round(7 * u);
        const bx = Math.round(r.x + r.w * l.ax);
        const by = Math.round(r.y + r.h * l.ay);
        txt
          .setOrigin(0, 0)
          .setAlign('left')
          .setPosition(bx + pad, by + pad);
        drawCaption(g, bx, by, txt.width + pad * 2, txt.height + pad * 2, line);
      } else {
        const bw = txt.width * 1.3 + 16 * u;
        const bh = txt.height * 1.45 + 12 * u;
        const cx = Math.min(r.x + r.w - bw / 2 - 4 * u, Math.max(r.x + bw / 2 + 4 * u, r.x + r.w * l.ax));
        const cy = Math.min(r.y + r.h - bh / 2 - 4 * u, Math.max(r.y + bh / 2 + 4 * u, r.y + r.h * l.ay));
        let tx = r.x + r.w;
        let ty = r.y + r.h;
        if (l.tail === 'hero' && v.hero) {
          tx = v.hero.x + v.hero.displayWidth * 0.25;
          ty = v.hero.y - v.hero.displayHeight * 0.85;
        } else if (l.tail === 'anchor') {
          const a = comicAnchor(r.id, Math.round(r.w), Math.round(r.h));
          if (a) {
            tx = Math.round(r.x) + a[0];
            ty = Math.round(r.y) + a[1];
          }
        } else if (Array.isArray(l.tail)) {
          tx = r.x + r.w * l.tail[0];
          ty = r.y + r.h * l.tail[1];
        }
        drawBubble(g, cx - bw / 2, cy - bh / 2, bw, bh, tx, ty, line);
        txt.setPosition(Math.round(cx), Math.round(cy));
      }
      v.texts.push(txt);
    }
  }

  /** Следующая панель, следующая страница или конец. */
  private advance(): void {
    if (this.done || this.turning) return;
    const now = this.time.now;
    if (now - this.lastTap < TAP_GAP) return;
    this.lastTap = now;
    this.hold = 0;
    const ids = COMIC_PAGES[this.page] ?? [];
    if (this.shown < ids.length) {
      const id = ids[this.shown];
      this.shown++;
      if (id === 'vortex') {
        this.ctx.audio.play('dodge');
        this.cameras.main.shake(220, 0.006);
      }
      if (id === 'arrival') this.cameras.main.flash(380, 255, 255, 255);
      this.reveal(this.shown - 1, true);
      return;
    }
    if (this.page < COMIC_PAGES.length - 1) this.turnPage();
    else this.finish();
  }

  /** Перелистнуть: текущая страница уходит, рамки новой появляются пустыми. */
  private turnPage(): void {
    this.turning = true;
    this.ctx.audio.play('click');
    const objs = [
      this.frames,
      ...this.views.flatMap((v) => [v.content, v.overlay, v.hero, ...v.texts]),
    ].filter((o): o is NonNullable<typeof o> => o !== null);
    this.tweens.add({
      targets: objs,
      alpha: 0,
      duration: 220,
      onComplete: () => {
        this.clearViews();
        this.page++;
        this.shown = 0;
        this.frames.setAlpha(1);
        this.layout();
        this.turning = false;
        this.hold = HOLD_MS.vortex - 500;
      },
    });
  }

  override update(_time: number, delta: number): void {
    if (this.done) return;
    this.time0 += delta / 1000;
    // Вихрь анимирован; перерисовка ~30 раз в секунду
    this.vortexClock += delta;
    if (this.vortexClock >= 33) {
      this.vortexClock = 0;
      for (const v of this.views) {
        if (v.rect.id !== 'vortex') continue;
        const tex = this.textures.get(v.texKey) as Phaser.Textures.CanvasTexture;
        paintComicPanel(tex.getContext(), 'vortex', tex.width, tex.height, this.time0);
        tex.refresh();
      }
    }
    if (this.turning) return;
    this.hold += delta;
    const ids = COMIC_PAGES[this.page] ?? [];
    const cur = ids[Math.max(0, this.shown - 1)];
    const wait = this.shown === 0 ? 350 : cur ? HOLD_MS[cur] : 2500;
    if (this.hold >= wait) {
      this.lastTap = 0;
      this.advance();
    }
  }

  private finish(): void {
    if (this.done) return;
    this.done = true;
    this.cameras.main.flash(500, 255, 255, 255);
    this.time.delayedCall(450, () => {
      this.scene.start('Game');
      this.scene.launch('UI');
    });
  }
}
