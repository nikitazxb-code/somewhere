import Phaser from 'phaser';
import { PALETTE } from '../art/palette';
import { TILE } from '../art/tiles';
import { Player } from '../entities/Player';
import { combineMove, keyboardVector, seekVector, type Vec2 } from '../input/moveVector';
import { getContext, type GameContext } from '../systems/context';
import { DEBUG } from '../systems/debug';
import { snapToScreenPixel, worldZoom } from '../systems/display';
import { WorldView } from '../systems/WorldView';
import { CHUNK } from '../world/chunk';
import { ChunkStore } from '../world/ChunkStore';
import { boxBlocked, moveBox } from '../world/collision';
import { Explored } from '../world/Explored';
import { WorldGen } from '../world/WorldGen';

type KeyMap = Record<'up' | 'down' | 'left' | 'right' | 'w' | 'a' | 's' | 'd', Phaser.Input.Keyboard.Key>;

/** Радиус открытия тумана вокруг героя (в тайлах). */
const REVEAL_RADIUS = 11;

/** Данные мира, которые нужны интерфейсу (мини-карта, отладка). */
export interface WorldInfo {
  gen: WorldGen;
  store: ChunkStore;
  explored: Explored;
  /** Позиция героя в тайлах. */
  playerTile: Vec2;
}

/** Игровой мир: чанки, герой, камера. Интерфейс живёт в UIScene. */
export class GameScene extends Phaser.Scene {
  private ctx!: GameContext;
  private player!: Player;
  private keys: KeyMap | null = null;
  private view!: WorldView;
  private debugGfx: Phaser.GameObjects.Graphics | null = null;
  private lastTile = { x: Number.NaN, y: Number.NaN };
  /** Цель движения мышью в координатах мира. */
  private walkTarget: Vec2 | null = null;
  world!: WorldInfo;

  constructor() {
    super('Game');
  }

  create(): void {
    this.ctx = getContext(this);
    const gen = new WorldGen(this.ctx.seed);
    const store = new ChunkStore(gen);
    this.world = { gen, store, explored: new Explored(), playerTile: { ...gen.spawn } };
    this.view = new WorldView(this, store);

    this.player = new Player(this, (gen.spawn.x + 0.5) * TILE, (gen.spawn.y + 0.5) * TILE);
    if (DEBUG) this.debugGfx = this.add.graphics().setDepth(1e6);

    this.setupKeyboard();
    this.applyZoom();
    this.events.on(Phaser.Scenes.Events.POST_UPDATE, this.postStep, this);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.applyZoom, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.applyZoom, this);
      this.events.off(Phaser.Scenes.Events.POST_UPDATE, this.postStep, this);
      this.view.destroy();
    });

    // Видимые чанки строятся сразу, чтобы первый кадр был без дыр
    this.view.update(this.cameras.main.worldView, Infinity);
    this.onTileChanged();
    // Игрок может играть: сообщаем площадке
    this.ctx.platform.gameReady();
  }

  private setupKeyboard(): void {
    const kb = this.input.keyboard;
    if (!kb) return;
    const K = Phaser.Input.Keyboard.KeyCodes;
    this.keys = {
      up: kb.addKey(K.UP),
      down: kb.addKey(K.DOWN),
      left: kb.addKey(K.LEFT),
      right: kb.addKey(K.RIGHT),
      w: kb.addKey(K.W),
      a: kb.addKey(K.A),
      s: kb.addKey(K.S),
      d: kb.addKey(K.D),
    };
    kb.addKey(K.SPACE).on('down', () => this.ctx.input.press('attack'));
    kb.addKey(K.E).on('down', () => this.ctx.input.press('action'));
    kb.addKey(K.SHIFT).on('down', () => this.ctx.input.press('dodge'));
    // Esc не перехватываем (без preventDefault): окна закроются на следующих этапах
    kb.removeCapture(K.ESC);
    kb.on('keydown', () => this.ctx.input.setScheme('keyboard'));
    if (DEBUG) {
      // Телепорт к курсору и ускорение для осмотра мира
      kb.addKey(K.T).on('down', () => {
        const m = this.ctx.input.mouseScreen;
        if (!m) return;
        const p = this.cameras.main.getWorldPoint(m.x, m.y);
        this.teleport(p.x, p.y);
      });
      kb.addKey(K.F).on('down', () => {
        this.player.speedMul = this.player.speedMul === 1 ? 6 : 1;
      });
    }
  }

  /** Телепорт с поиском ближайшего свободного места. */
  teleport(x: number, y: number): void {
    const blocked = (tx: number, ty: number) => this.world.store.isBlocked(tx, ty);
    for (let r = 0; r < 40; r++)
      for (let a = 0; a < Math.max(1, r * 6); a++) {
        const ang = (a / Math.max(1, r * 6)) * Math.PI * 2;
        const px = x + Math.cos(ang) * r * TILE;
        const py = y + Math.sin(ang) * r * TILE;
        if (!boxBlocked({ x: px, y: py, w: Player.BOX_W, h: Player.BOX_H }, TILE, blocked)) {
          this.player.setPosition(px, py);
          this.walkTarget = null;
          return;
        }
      }
  }

  /** Целый масштаб мира под текущий размер экрана. */
  private applyZoom(): void {
    const cam = this.cameras.main;
    cam.setSize(this.scale.width, this.scale.height);
    cam.setZoom(worldZoom(this.scale.width, this.scale.height));
    this.updateCamera();
  }

  private updateCamera(): void {
    const cam = this.cameras.main;
    // Центр камеры на герое, округлённый до реального пикселя
    const cx = snapToScreenPixel(this.player.x, cam.zoom);
    const cy = snapToScreenPixel(this.player.y - 8, cam.zoom);
    cam.setScroll(cx - cam.width / 2, cy - cam.height / 2);
    // worldView пересчитывается при рендере; для загрузки чанков считаем сами
    const w = cam.width / cam.zoom;
    const h = cam.height / cam.zoom;
    cam.worldView.setTo(cx - w / 2, cy - h / 2, w, h);
  }

  override update(_time: number, deltaMs: number): void {
    const dt = Math.min(deltaMs, 100) / 1000;
    const input = this.ctx.input;

    const k = this.keys;
    input.keys = k
      ? keyboardVector(
          k.left.isDown || k.a.isDown,
          k.right.isDown || k.d.isDown,
          k.up.isDown || k.w.isDown,
          k.down.isDown || k.s.isDown,
        )
      : { x: 0, y: 0 };

    // Мышь: клик задаёт цель; пока ЛКМ зажата, цель следует за курсором
    const click = input.clickScreen;
    input.clickScreen = null;
    if (click) {
      const p = this.cameras.main.getWorldPoint(click.x, click.y);
      this.walkTarget = { x: p.x, y: p.y };
    }
    if (input.mouseHeld && input.mouseScreen) {
      const p = this.cameras.main.getWorldPoint(input.mouseScreen.x, input.mouseScreen.y);
      this.walkTarget = { x: p.x, y: p.y };
    }
    const center = { x: this.player.x, y: this.player.y - 8 };
    const seek = this.walkTarget ? seekVector(center, this.walkTarget, 2) : { x: 0, y: 0 };
    if (this.walkTarget && seek.x === 0 && seek.y === 0 && !input.mouseHeld) this.walkTarget = null;
    if (input.stick.x !== 0 || input.stick.y !== 0 || input.keys.x !== 0 || input.keys.y !== 0)
      this.walkTarget = null;

    const move = combineMove(input.keys, input.stick, seek);

    if (input.consume('attack')) this.player.attack();
    if (input.consume('dodge')) {
      let dir: Vec2 | null = move;
      if (input.scheme === 'mouse' && input.aimScreen) {
        const p = this.cameras.main.getWorldPoint(input.aimScreen.x, input.aimScreen.y);
        dir = { x: p.x - center.x, y: p.y - center.y };
        this.walkTarget = null;
      }
      this.player.dodge(dir);
    }
    if (input.consume('action')) this.events.emit('toast', 'hint.action.none');

    const vel = this.player.tick(dt, move);
    const store = this.world.store;
    const next = moveBox(
      { x: this.player.x, y: this.player.y, w: Player.BOX_W, h: Player.BOX_H },
      vel.x * dt,
      vel.y * dt,
      TILE,
      (tx, ty) => store.isBlocked(tx, ty),
    );
    // Упёрлись в стену при ходьбе к цели мыши: цель сбрасываем
    if (this.walkTarget && next.x === this.player.x && next.y === this.player.y) this.walkTarget = null;
    this.player.setPosition(next.x, next.y);
  }

  /** После обновления: визуал героя, камера, догрузка чанков. */
  private postStep(): void {
    this.player.syncVisuals();
    this.updateCamera();
    this.view.update(this.cameras.main.worldView, 4);
    const tx = Math.floor(this.player.x / TILE);
    const ty = Math.floor((this.player.y - 2) / TILE);
    if (tx !== this.lastTile.x || ty !== this.lastTile.y) {
      this.lastTile = { x: tx, y: ty };
      this.onTileChanged();
    }
    if (this.debugGfx) this.drawDebug();
  }

  private onTileChanged(): void {
    const tx = Math.floor(this.player.x / TILE);
    const ty = Math.floor((this.player.y - 2) / TILE);
    this.world.playerTile = { x: tx, y: ty };
    this.world.explored.reveal(tx, ty, REVEAL_RADIUS);
    this.events.emit('player-tile', tx, ty);
  }

  private drawDebug(): void {
    const g = this.debugGfx;
    if (!g) return;
    g.clear();
    g.lineStyle(1 / this.cameras.main.zoom, PALETTE.uiAccent, 0.8);
    const size = CHUNK * TILE;
    for (const c of this.view.loadedChunks()) g.strokeRect(c.cx * size, c.cy * size, size, size);
  }

  getPlayerTile(): Vec2 {
    return this.world ? { ...this.world.playerTile } : { x: 0, y: 0 };
  }

  getLoadedChunkCount(): number {
    return this.view ? this.view.loadedCount : 0;
  }
}
