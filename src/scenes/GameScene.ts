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
import type { TileWorld } from '../world/TileWorld';
import type { Site } from '../world/siteLayout';
import { Chests } from '../systems/Chests';
import { Dungeons } from '../systems/Dungeons';
import { nearestInteractable, type Interactable } from '../systems/interact';
import { SiteManager, villageName } from '../systems/SiteManager';
import { buy, sell, stockFor } from '../systems/trade';
import { WorldChanges } from '../systems/WorldChanges';
import { BossFight } from '../systems/BossFight';
import { QuestDirector, type CustomTalk, type QuestTarget } from '../systems/QuestDirector';
import { QuestState } from '../systems/QuestState';
import { Npc } from '../entities/Npc';

type KeyMap = Record<'up' | 'down' | 'left' | 'right' | 'w' | 'a' | 's' | 'd', Phaser.Input.Keyboard.Key>;

/** Радиус открытия тумана вокруг героя (в тайлах). */
const REVEAL_RADIUS = 11;
/** Дистанция взаимодействия с костром (пиксели мира). */
const CAMPFIRE_REACH = 26;
/** Разговор с жителем: данные для окна диалога. */
export interface TalkRequest {
  npcId: string;
  dialogueId: string;
  /** Площадка жителя (у наставника её нет). */
  site: Site | null;
  village: string;
  /** С какого узла начать диалог. */
  start?: string;
  /** Разговор, собранный кодом (поручения), вместо диалога из данных. */
  custom?: CustomTalk;
}

/** Задержка перед экраном смерти, мс: облачко успевает исчезнуть. */
const DEATH_SCREEN_DELAY = 900;

/** Данные мира, которые нужны интерфейсу (мини-карта, отладка). */
export interface WorldInfo {
  gen: WorldGen;
  /** Поверхность. */
  store: ChunkStore;
  /** Текущий тайловый мир: поверхность или подземелье. */
  tiles: TileWorld;
  /** Туман текущего мира. */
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
  /** Ближайшая цель для кнопки действия и её подсказка. */
  private focus: Interactable | null = null;
  private focusKey = '';
  readonly changes = new WorldChanges();
  private chests!: Chests;
  private sites!: SiteManager;
  private dungeons!: Dungeons;
  /** Туман поверхности (пока герой в подземелье). */
  private surfaceExplored!: Explored;
  world!: WorldInfo;
  hero!: HeroState;
  readonly quests = new QuestState();
  director!: QuestDirector;
  bossFight!: BossFight;
  private mentor!: Npc;

  constructor() {
    super('Game');
  }

  create(): void {
    this.ctx = getContext(this);
    const gen = new WorldGen(this.ctx.seed);
    const store = new ChunkStore(gen);
    this.surfaceExplored = new Explored();
    this.world = { gen, store, tiles: store, explored: this.surfaceExplored, playerTile: { ...gen.spawn } };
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
    this.combat.onMobKilled = (m) => {
      if (this.dungeons.onKilled(m)) this.notify('toast.bossDown');
      const boss = this.bossFight.onKilled(m);
      if (boss) {
        this.changes.defeatedBosses.add(boss);
        this.notify('boss.down', { name: `mob.${m.def.id}` });
        this.director.onBossKilled(boss);
      }
      this.director.onKill(m.def.id, m.tag);
    };
    this.chests = new Chests(this, this.changes, (table, x, y) => {
      this.effects.puff(x, y, 0.8);
      // Квестовый сундук: предмет сразу в сумку
      if (table.startsWith('quest:')) {
        const item = table.slice(6);
        this.hero.addItem(item);
        this.notify('quest.found', { name: `item.${item}` });
        return;
      }
      this.combat.dropLoot(table, x, y);
      this.notify('toast.chestOpened');
    });
    // Наставник у костра старта
    const mentorDef = GAME_DATA.npcs.get('mentor');
    if (!mentorDef) throw new Error('Нет наставника в data/npcs.json');
    this.mentor = new Npc(this, mentorDef, fx + TILE * 1.5, fy + TILE * 0.4, 0);
    this.director = new QuestDirector(
      this.ctx.seed,
      gen.sites,
      this.quests,
      this.hero,
      { x: this.mentor.x, y: this.mentor.y },
      {
        notify: (key, params) => this.notify(key, params),
        ending: () => this.playEnding(),
      },
    );
    this.bossFight = new BossFight(this, this.mobs, this.combat, this.effects, this.rng, {
      canFight: (id) => this.director.canFight(id, this.changes.defeatedBosses.has(id)),
      notify: (key, params) => this.notify(key, params),
    });
    this.dungeons = new Dungeons(this.ctx.seed, this.changes);
    this.sites = new SiteManager(this, gen.sites, this.ctx.seed, this.changes, this.chests, this.rng, {
      talk: (npc, site) => this.talk(npc, site),
      enterDungeon: (site) => this.enterDungeon(site),
      bless: () => {
        this.hero.restore();
        this.effects.puff(this.player.x, this.player.cy, 1.2);
        this.notify('toast.blessed');
      },
      spawnGuards: (mob, x, y, tag) => this.spawnGuards(mob, x, y, tag),
      enterVillage: (site) => {
        this.notify('village.welcome', { name: villageName(this.ctx.seed, site) });
        this.director.onEnterVillage();
      },
      arm: (site, id, spot) => this.bossFight.arm(site, id, spot),
      disarm: (site) => this.bossFight.disarm(site),
      monolith: () => this.director.monolith(),
      extras: (site) => this.director.extras(site),
    });
    this.mobs.isSafe = (x, y) => !this.dungeons.current && this.sites.isSafe(x, y);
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
      this.sites.clear();
      this.chests.remove();
      this.bossFight.destroy();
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
      pickWeighted(mobsForBiome(this.world.tiles.biomeAt(tx, ty)), () => this.rng.next()) ??
      GAME_DATA.mobs.get('wolf');
    return def ? this.mobs.spawnPack(def, x, y) : 0;
  }

  /** Охрана площадки: стая не меньше трёх, с меткой площадки (для поручения «зачистить»). */
  private spawnGuards(mob: string | null, x: number, y: number, tag: string): void {
    const biome = this.world.tiles.biomeAt(Math.floor(x / TILE), Math.floor(y / TILE));
    const def =
      (mob ? GAME_DATA.mobs.get(mob) : null) ?? pickWeighted(mobsForBiome(biome), () => this.rng.next());
    if (def) this.mobs.spawnPack(def, x, y, tag, 3);
  }

  /** Телепорт с поиском ближайшего свободного места. */
  teleport(x: number, y: number): void {
    const blocked = (tx: number, ty: number) => this.world.tiles.isBlocked(tx, ty);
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
      const store = this.world.tiles;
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
    if (!this.dungeons.current) {
      const blocked = (tx: number, ty: number) => this.world.tiles.isBlocked(tx, ty);
      this.sites.update(dt, { x: this.player.x, y: this.player.y }, blocked);
      this.mentor.update(dt, this.rng, blocked);
      this.bossFight.update(dt, dead ? null : { x: this.player.x, y: this.player.cy });
    }
    this.updateFocus();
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

  /** Все цели кнопки действия в текущем мире. */
  private interactables(): Interactable[] {
    if (this.dungeons.current)
      return [...this.dungeons.interactables(() => this.leaveDungeon()), ...this.chests.interactables()];
    const fire: Interactable = {
      x: this.campfire.x,
      y: this.campfire.y,
      reach: CAMPFIRE_REACH,
      hint: 'hint.campfire',
      act: () => {
        this.hero.restore();
        this.respawnPoint = { x: this.campfire.x, y: this.campfire.y + TILE * 1.5 };
        this.notify('toast.rested');
      },
    };
    const mentor: Interactable = {
      key: 'mentor',
      x: this.mentor.x,
      y: this.mentor.y,
      reach: 30,
      hint: 'hint.talk',
      params: { name: 'npc.mentor' },
      act: () => this.talk(this.mentor, null),
    };
    return [mentor, fire, ...this.sites.interactables(), ...this.chests.interactables()];
  }

  /** Подсказка при подходе к новой цели. */
  private updateFocus(): void {
    const p = { x: this.player.x, y: this.player.y };
    this.focus = this.player.dead ? null : nearestInteractable(this.interactables(), p);
    const f = this.focus;
    const key = f ? (f.key ?? `${f.hint}@${Math.round(f.x)},${Math.round(f.y)}`) : '';
    if (key && key !== this.focusKey && this.focus) {
      const touch = this.ctx.input.scheme === 'touch' && this.focus.hint === 'hint.talk';
      this.notify(touch ? 'hint.talkTouch' : this.focus.hint, this.focus.params);
    }
    this.focusKey = key;
  }

  /** Кнопка действия: ближайшая цель (житель, сундук, вход, костёр…). */
  private doAction(): void {
    const target = nearestInteractable(this.interactables(), { x: this.player.x, y: this.player.y });
    if (target) target.act();
    else this.notify('hint.action.none');
  }

  private talk(npc: Npc, site: Site | null): void {
    npc.faceAndHold({ x: this.player.x, y: this.player.y }, 30);
    const route = this.director.route(npc.def.role, site);
    const req: TalkRequest = {
      npcId: npc.def.id,
      dialogueId: npc.def.dialogue,
      site,
      village: site?.kind === 'village' ? villageName(this.ctx.seed, site) : '',
    };
    if (route.kind === 'custom') req.custom = route.talk;
    else if (route.start) req.start = route.start;
    this.walkTarget = null;
    this.engage = null;
    this.events.emit('talk', req);
  }

  /** Случайное число для выбора реплик. */
  randInt(n: number): number {
    return this.rng.int(0, Math.max(0, n - 1));
  }

  /** Действие quest в диалоге с жителем. */
  questAction(req: TalkRequest): CustomTalk | null {
    const def = GAME_DATA.npcs.get(req.npcId);
    return def ? this.director.action(def.role, req.site) : null;
  }

  /** Выбор в разговоре о поручении. */
  questChoose(id: string, req: TalkRequest): CustomTalk | null {
    return id === 'close' ? null : this.director.choose(id, req.site);
  }

  /** Цель отслеживаемого поручения (для стрелки). */
  questTarget(): QuestTarget | null {
    if (this.dungeons.current) return null;
    return this.director.target({ x: this.player.x, y: this.player.y });
  }

  /** Монолит разбит: мир на паузе, поверх сцена финала. */
  private playEnding(): void {
    this.ctx.input.reset();
    this.scene.sleep('UI');
    this.scene.pause();
    this.scene.launch('Ending');
  }

  /** Финал увиден: дальше песочница, Монолит разбит. */
  finishStory(): void {
    this.quests.advance('done');
    this.sites.breakMonolith();
  }

  /** Товары торговца деревни. */
  tradeStock(site: Site): string[] {
    const trader = [...GAME_DATA.npcs.values()].find((n) => n.role === 'trader');
    return trader ? stockFor(this.ctx.seed, site.id, trader.stock) : [];
  }

  buyItem(id: string): void {
    const def = GAME_DATA.items.get(id);
    if (!def) return;
    const r = buy(this.hero, def);
    this.notify(r === 'ok' ? 'trade.bought' : 'trade.noGold', { name: `item.${id}` });
  }

  sellItem(id: string): void {
    const def = GAME_DATA.items.get(id);
    if (def && sell(this.hero, def) === 'ok') this.notify('trade.sold', { name: `item.${id}` });
  }

  /** Отдых в трактире: полное здоровье и новая точка возрождения. */
  innRest(site: Site): void {
    this.hero.restore();
    const inn = this.sites.innOf(site);
    if (inn) this.respawnPoint = inn;
    this.notify('toast.innRest');
  }

  /** Сменить тайловый мир: вид, мобы, бой, туман. */
  private switchWorld(tiles: TileWorld, explored: Explored): void {
    this.view.destroy();
    this.view = new WorldView(this, tiles);
    this.world.tiles = tiles;
    this.world.explored = explored;
    this.mobs.setWorld(tiles);
    this.combat.setWorld(tiles);
    this.walkTarget = null;
    this.engage = null;
    this.focusKey = '';
    this.ctx.input.reset();
    this.events.emit('world-changed');
  }

  private enterDungeon(site: Site): void {
    const visit = this.dungeons.enter(site, { x: this.player.x, y: this.player.y + TILE });
    this.bossFight.reset();
    this.mentor.setVisible(false);
    this.sites.clear();
    this.chests.remove();
    this.campfire.setVisible(false);
    this.mobs.spawning = false;
    this.mobs.despawnFar = false;
    this.switchWorld(visit.store, new Explored());
    const p = this.dungeons.startPoint;
    this.teleport(p.x, p.y);
    this.dungeons.populate(this.mobs, this.chests);
    this.afterTeleport();
    this.notify('toast.dungeonIn');
  }

  private leaveDungeon(silent = false): void {
    const back = this.dungeons.leave();
    if (!back) return;
    this.chests.remove();
    this.campfire.setVisible(true);
    this.mentor.setVisible(true);
    this.mobs.spawning = true;
    this.mobs.despawnFar = true;
    this.switchWorld(this.world.store, this.surfaceExplored);
    this.teleport(back.x, back.y);
    this.afterTeleport();
    if (!silent) this.notify('toast.dungeonOut');
  }

  /** После резкой смены места: камера и чанки без задержки. */
  private afterTeleport(): void {
    this.updateCamera();
    this.view.update(this.cameras.main.worldView, Infinity);
    this.onTileChanged();
  }

  get inDungeon(): boolean {
    return this.dungeons.current !== null;
  }

  private onDeath(): void {
    this.bossFight.reset();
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
      // Из подземелья возвращаемся на поверхность, к точке возрождения
      if (this.dungeons.current) this.leaveDungeon(true);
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

  get heroPos(): Vec2 {
    return { x: this.player.x, y: this.player.y };
  }

  get isPlayerDead(): boolean {
    return this.player.dead;
  }
}
