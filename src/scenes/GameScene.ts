import Phaser from 'phaser';
import { TEX } from '../art/textures';
import { BLOCKING_TILES, TILE } from '../art/tiles';
import { Player } from '../entities/Player';
import { combineMove, keyboardVector, seekVector, type Vec2 } from '../input/moveVector';
import { getContext, type GameContext } from '../systems/context';
import { DEBUG } from '../systems/debug';
import { snapToScreenPixel, worldZoom } from '../systems/display';
import { generateTestField } from '../world/testField';

type KeyMap = Record<'up' | 'down' | 'left' | 'right' | 'w' | 'a' | 's' | 'd', Phaser.Input.Keyboard.Key>;

/** Игровой мир: карта, герой, камера. Интерфейс живёт в UIScene. */
export class GameScene extends Phaser.Scene {
  private ctx!: GameContext;
  private player!: Player;
  private keys!: KeyMap;
  /** Цель движения мышью в координатах мира. */
  private walkTarget: Vec2 | null = null;

  constructor() {
    super('Game');
  }

  create(): void {
    this.ctx = getContext(this);
    const field = generateTestField(this.ctx.seed);

    const map = this.make.tilemap({
      tileWidth: TILE,
      tileHeight: TILE,
      width: field.width,
      height: field.height,
    });
    const tileset = map.addTilesetImage(TEX.tiles, TEX.tiles, TILE, TILE, 0, 0);
    if (!tileset) throw new Error('Не удалось создать тайлсет');
    const ground = map.createBlankLayer('ground', tileset);
    const objects = map.createBlankLayer('objects', tileset);
    if (!ground || !objects) throw new Error('Не удалось создать слои карты');
    ground.putTilesAt(field.ground, 0, 0);
    objects.putTilesAt(field.objects, 0, 0);
    ground.setCollision([...BLOCKING_TILES]);
    objects.setCollision([...BLOCKING_TILES]);
    ground.setDepth(-10);
    objects.setDepth(-5);

    const worldW = field.width * TILE;
    const worldH = field.height * TILE;
    this.physics.world.setBounds(0, 0, worldW, worldH);

    this.player = new Player(this, (field.spawn.x + 0.5) * TILE, (field.spawn.y + 0.5) * TILE);
    this.physics.add.collider(this.player, ground);
    this.physics.add.collider(this.player, objects);

    this.setupKeyboard();
    this.applyZoom();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.onResize, this);
    this.events.on(Phaser.Scenes.Events.POST_UPDATE, this.postStep, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.onResize, this);
      this.events.off(Phaser.Scenes.Events.POST_UPDATE, this.postStep, this);
    });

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
      // Телепорт к курсору
      kb.addKey(K.T).on('down', () => {
        const m = this.ctx.input.mouseScreen;
        if (!m) return;
        const p = this.cameras.main.getWorldPoint(m.x, m.y);
        this.player.setPosition(p.x, p.y);
      });
    }
  }

  private onResize(): void {
    this.applyZoom();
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

    // Мышь: пока ЛКМ зажата, цель следует за курсором; после отпускания идём до точки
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
        dir = { x: p.x - this.player.x, y: p.y - (this.player.y - 8) };
        this.walkTarget = null;
      }
      this.player.dodge(dir);
    }
    if (input.consume('action')) this.events.emit('toast', 'hint.action.none');

    this.player.tick(dt, move);
  }

  /** После шага физики: визуал героя и камера. */
  postStep(): void {
    this.player.syncVisuals();
    this.updateCamera();
  }

  getPlayerTile(): Vec2 {
    return { x: Math.floor(this.player.x / TILE), y: Math.floor(this.player.y / TILE) };
  }
}
