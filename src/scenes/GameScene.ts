import Phaser from 'phaser';
import { PALETTE } from '../art/palette';
import { TEX } from '../art/textures';
import { TILE } from '../art/tiles';
import { GAME_DATA } from '../data/gameData';
import type { Mob } from '../entities/Mob';
import { Player } from '../entities/Player';
import {
  combineMove,
  facingVector,
  keyboardVector,
  length,
  seekVector,
  type Vec2,
} from '../input/moveVector';
import { goldAfterDeath } from '../systems/combat';
import { CombatSystem } from '../systems/CombatSystem';
import { getContext, type GameContext } from '../systems/context';
import { DEBUG } from '../systems/debug';
import { snapToScreenPixel, worldZoom } from '../systems/display';
import { Drops } from '../systems/Drops';
import { Effects } from '../systems/Effects';
import { DODGE_STAMINA, HeroState } from '../systems/HeroState';
import { t } from '../systems/I18n';
import { MobManager } from '../systems/MobManager';
import { Projectiles } from '../systems/Projectiles';
import { mobsForBiome, pickWeighted } from '../systems/spawnTable';
import { WorldView } from '../systems/WorldView';
import { CHUNK } from '../world/chunk';
import { ChunkStore } from '../world/ChunkStore';
import { boxBlocked, moveBox } from '../world/collision';
import { Explored } from '../world/Explored';
import { mix32, Rng } from '../world/rng';
import { WorldGen } from '../world/WorldGen';

type KeyMap = Record<'up' | 'down' | 'left' | 'right' | 'w' | 'a' | 's' | 'd', Phaser.Input.Keyboard.Key>;

/** Радиус открытия тумана вокруг героя (в тайлах). */
const REVEAL_RADIUS = 11;
/** Дистанция взаимодействия с костром (пиксели мира). */
const CAMPFIRE_REACH = 26;
/** Задержка перед экраном смерти, мс: облачко успевает исчезнуть. */
const DEATH_SCREEN_DELAY = 900;

/** Данные мира, которые нужны интерфейсу (мини-карта, отладка). */
export interface WorldInfo {
  gen: WorldGen;
  store: ChunkStore;
  explored: Explored;
  /** Позиция героя в тайлах. */
  playerTile: Vec2;
}

/** Игровой мир: чанки, герой, мобы, камера. Интерфейс живёт в UIScene. */
export class GameScene extends Phaser.Scene {
  private ctx!: GameContext;
  private player!: Player;
  private keys: KeyMap | null = null;
  private view!: WorldView;
  private debugGfx: Phaser.GameObjects.Graphics | null = null;
  private lastTile = { x: Number.NaN, y: Number.NaN };
  /** Цель движения мышью в координатах мира. */
  private walkTarget: Vec2 | null = null;
  /** Моб, по которому кликнули мышью: идём к нему и бьём. */
  private engage: Mob | null = null;
  private mobs!: MobManager;
  private combat!: CombatSystem;
  private rng!: Rng;
  private effects!: Effects;
  private campfire!: Phaser.GameObjects.Sprite;
  private respawnPoint: Vec2 = { x: 0, y: 0 };
  private nearFire = false;
  world!: WorldInfo;
  hero!: HeroState;

  constructor() {
    super('Game');
  }

  create(): void {
    this.ctx = getContext(this);
    const gen = new WorldGen(this.ctx.seed);
    const store = new ChunkStore(gen);
    this.world = { gen, store, explored: new Explored(), playerTile: { ...gen.spawn } };
    this.view = new WorldView(this, store);
    this.hero = new HeroState();
    // Случайность боя и спавна: не влияет на мир, но тоже без Math.random
    this.rng = new Rng(mix32(this.ctx.seed ^ Math.floor(performance.now() * 1000)));

    // Костёр в точке старта: точка возрождения и отдыха
    const fx = (gen.spawn.x + 0.5) * TILE;
    const fy = (gen.spawn.y + 0.5) * TILE;
    this.campfire = this.add
      .sprite(fx, fy, TEX.campfire, 0)
      .setOrigin(0.5, 13 / 16)
      .setDepth(fy);
    this.campfire.play('campfire');
    this.respawnPoint = { x: fx, y: fy + TILE * 1.5 };

    this.player = new Player(this, this.respawnPoint.x, this.respawnPoint.y);
    this.mobs = new MobManager(this, store, this.rng);
    this.effects = new Effects(this);
    this.mobs.safePoints = [{ x: fx, y: fy }];
    this.combat = new CombatSystem(
      this.hero,
      this.player,
      this.mobs,
      new Projectiles(this),
      new Drops(this),
      this.effects,
      store,
      this.rng,
      (key, params) => this.notify(key, params),
    );
    this.combat.onPlayerDeath = () => this.onDeath();
    this.hero.leveledUp.on((lv) => {
      this.notify('toast.levelUp', { n: lv });
      this.effects.puff(this.player.x, this.player.cy, 1.4);
    });
    if (DEBUG) this.debugGfx = this.add.graphics().setDepth(1e6);

    this.setupKeyboard();
    this.applyZoom();
    this.events.on(Phaser.Scenes.Events.POST_UPDATE, this.postStep, this);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.applyZoom, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.applyZoom, this);
      this.events.off(Phaser.Scenes.Events.POST_UPDATE, this.postStep, this);
      this.view.destroy();
      this.mobs.destroy();
    });

    // Видимые чанки строятся сразу, чтобы первый кадр был без дыр
    this.view.update(this.cameras.main.worldView, Infinity);
    this.onTileChanged();
    // Игрок может играть: сообщаем площадке
    this.ctx.platform.gameReady();
  }

  /** Сообщение в ленту интерфейса. Параметр name — ключ i18n, переводится здесь. */
  notify(key: string, params?: Record<string, string | number>): void {
    const p = params ? { ...params } : undefined;
    if (p && typeof p.name === 'string') p.name = t(p.name);
    this.events.emit('toast', t(key, p));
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
    kb.addKey(K.ONE).on('down', () => this.ctx.input.press('quick'));
    // Esc не перехватываем (без preventDefault): окна закроются на следующих этапах
    kb.removeCapture(K.ESC);
    kb.on('keydown', () => this.ctx.input.setScheme('keyboard'));
    if (DEBUG) {
      // Телепорт к курсору, ускорение, бессмертие, моб у курсора
      kb.addKey(K.T).on('down', () => {
        const p = this.cursorWorld();
        if (p) this.teleport(p.x, p.y);
      });
      kb.addKey(K.F).on('down', () => {
        this.player.speedMul = this.player.speedMul === 1 ? 6 : 1;
      });
      kb.addKey(K.G).on('down', () => {
        this.player.god = !this.player.god;
      });
      kb.addKey(K.N).on('down', () => {
        const p = this.cursorWorld();
        if (p) this.debugSpawn(p.x, p.y);
      });
    }
  }

  private cursorWorld(): Vec2 | null {
    const m = this.ctx.input.mouseScreen;
    if (!m) return null;
    const p = this.cameras.main.getWorldPoint(m.x, m.y);
    return { x: p.x, y: p.y };
  }

  /** Отладка: стая местных мобов (или волки, если в биоме никого) у точки. */
  debugSpawn(x: number, y: number, id?: string): number {
    const tx = Math.floor(x / TILE);
    const ty = Math.floor(y / TILE);
    const def =
      (id ? GAME_DATA.mobs.get(id) : null) ??
      pickWeighted(mobsForBiome(this.world.store.biomeAt(tx, ty)), () => this.rng.next()) ??
      GAME_DATA.mobs.get('wolf');
    return def ? this.mobs.spawnPack(def, x, y) : 0;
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
          this.engage = null;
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

    const dead = this.player.dead;
    const center = { x: this.player.x, y: this.player.cy };
    let move: Vec2 = { x: 0, y: 0 };

    if (dead) {
      // Мёртвый герой не управляется; ввод не должен копиться
      input.clickScreen = null;
      input.consume('attack');
      input.consume('dodge');
      input.consume('action');
      input.consume('quick');
    } else {
      this.handlePointerTargets();
      if (length(input.keys) > 0 || length(input.stick) > 0) {
        this.walkTarget = null;
        this.engage = null;
      }

      let seek: Vec2 = { x: 0, y: 0 };
      if (this.engage) {
        const m = this.engage;
        const dir = { x: m.cx - center.x, y: m.cy - center.y };
        if (Math.hypot(dir.x, dir.y) <= this.combat.reachFor(m) - 2) this.combat.playerAttack(dir);
        else seek = seekVector(center, { x: m.cx, y: m.cy }, 2);
      } else if (this.walkTarget) {
        seek = seekVector(center, this.walkTarget, 2);
        if (seek.x === 0 && seek.y === 0 && !input.mouseHeld) this.walkTarget = null;
      }
      move = combineMove(input.keys, input.stick, seek);

      if (input.consume('attack')) this.combat.playerAttack(this.aimDir(move));
      if (input.consume('dodge')) this.tryDodge(move, center);
      if (input.consume('action')) this.doAction();
      if (input.consume('quick')) this.quickHeal();
    }

    this.hero.regen(dt);
    this.player.moveMul = this.hero.speedMul();
    const vel = this.player.tick(dt, move);
    if (!dead) {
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

    const target = dead ? null : { x: this.player.x, y: this.player.cy };
    this.mobs.update(
      dt,
      { pos: target },
      { x: this.player.x, y: this.player.y },
      this.cameras.main.worldView,
      {
        strike: (m) => this.combat.mobStrike(m),
      },
    );
    this.combat.update(dt);
    if (this.engage && (this.engage.dead || this.engage.asleep)) this.engage = null;
    this.checkCampfire();
  }

  /** Клик и удержание мыши: по мобу — атака, по земле — ходьба. */
  private handlePointerTargets(): void {
    const input = this.ctx.input;
    const click = input.clickScreen;
    input.clickScreen = null;
    const at = click ?? (input.mouseHeld ? input.mouseScreen : null);
    if (!at) return;
    const p = this.cameras.main.getWorldPoint(at.x, at.y);
    const mob = this.mobs.pick(p.x, p.y);
    if (mob) {
      this.engage = mob;
      this.walkTarget = null;
    } else {
      this.engage = null;
      this.walkTarget = { x: p.x, y: p.y };
    }
  }

  /**
   * Направление удара по схеме ввода: мышь — к курсору; touch — автоприцел
   * на ближайшего врага; клавиатура — мягкий доводчик в сторону взгляда.
   */
  private aimDir(move: Vec2): Vec2 {
    const input = this.ctx.input;
    const c = { x: this.player.x, y: this.player.cy };
    if (input.scheme === 'mouse') {
      const p = this.cursorWorld();
      if (p) return { x: p.x - c.x, y: p.y - c.y };
    }
    const touch = input.scheme === 'touch';
    const facing = length(move) > 0.01 ? move : facingVector(this.player.facing);
    const target = this.combat.autoAim(touch ? null : facing, touch ? 28 : 6);
    if (target) return { x: target.cx - c.x, y: target.cy - c.y };
    return facing;
  }

  private tryDodge(move: Vec2, center: Vec2): void {
    const input = this.ctx.input;
    if (!this.player.dodgeReady) return;
    if (!this.hero.spendStamina(DODGE_STAMINA)) {
      this.notify('toast.noStamina');
      return;
    }
    let dir: Vec2 | null = move;
    if (input.scheme === 'mouse' && input.aimScreen) {
      const p = this.cameras.main.getWorldPoint(input.aimScreen.x, input.aimScreen.y);
      dir = { x: p.x - center.x, y: p.y - center.y };
      this.walkTarget = null;
      this.engage = null;
    }
    this.player.dodge(dir);
  }

  /** Предложение перков на выбор (пусто, если выбирать нечего). */
  perkOffer(): string[] {
    return this.hero.ensureOffer(() => this.rng.next());
  }

  /** Быстрый слот: подходящее зелье или еда. */
  quickHeal(): void {
    const id = this.hero.quickHealItem();
    if (!id) {
      this.notify('toast.noHeal');
      return;
    }
    this.useItem(id);
  }

  /** Использовать расходник (быстрый слот или инвентарь). */
  useItem(id: string): void {
    if (this.player.dead) return;
    const r = this.hero.useItem(id);
    if (r === 'ok') this.notify('toast.used', { name: `item.${id}` });
    else if (r === 'full') this.notify('toast.hpFull');
  }

  /** Кнопка действия: у костра — отдых и новая точка возрождения. */
  private doAction(): void {
    if (this.distToFire() <= CAMPFIRE_REACH) {
      this.hero.restore();
      this.respawnPoint = { x: this.campfire.x, y: this.campfire.y + TILE * 1.5 };
      this.notify('toast.rested');
      return;
    }
    this.notify('hint.action.none');
  }

  private distToFire(): number {
    return Math.hypot(this.player.x - this.campfire.x, this.player.y - this.campfire.y);
  }

  private checkCampfire(): void {
    const near = !this.player.dead && this.distToFire() <= CAMPFIRE_REACH;
    if (near && !this.nearFire) this.notify('hint.campfire');
    this.nearFire = near;
  }

  private onDeath(): void {
    this.walkTarget = null;
    this.engage = null;
    this.time.delayedCall(DEATH_SCREEN_DELAY, () => this.events.emit('player-died'));
  }

  /**
   * Возрождение: у костра (с потерей части золота) или на месте (после рекламы).
   * Прогресс не теряется.
   */
  respawn(here: boolean): void {
    if (!this.player.dead) return;
    if (here) {
      this.player.revive(this.player.x, this.player.y);
      this.player.grantInvuln(2.5);
    } else {
      const lost = this.hero.gold - goldAfterDeath(this.hero.gold);
      if (lost > 0) {
        this.hero.addGold(-lost);
        this.notify('toast.goldLost', { n: lost });
      }
      this.player.revive(this.respawnPoint.x, this.respawnPoint.y);
      this.player.grantInvuln(1.5);
      this.mobs.clearAround(this.respawnPoint.x, this.respawnPoint.y, 10 * TILE);
    }
    this.hero.restore();
    this.ctx.input.reset();
    this.updateCamera();
    this.events.emit('player-respawned');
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

  /** Для отладочного оверлея. */
  debugInfo(): { mobs: number; god: boolean } {
    return { mobs: this.mobs ? this.mobs.aliveCount : 0, god: this.player?.god ?? false };
  }

  get isPlayerDead(): boolean {
    return this.player.dead;
  }
}
