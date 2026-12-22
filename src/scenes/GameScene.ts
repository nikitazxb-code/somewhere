import { matches } from '../input/keyBindings';
import type { MapPin } from '../systems/mapPins';
import Phaser from 'phaser';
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
import {
  AD_ASH_COOLDOWN,
  AD_BLESSING,
  AD_GOLD_COOLDOWN,
  AdPacer,
  adGoldReward,
  ashReward,
} from '../systems/Ads';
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
import { CHUNK, tileToChunk } from '../world/chunk';
import { ChunkStore } from '../world/ChunkStore';
import { boxBlocked, findFreeSpot, moveBox } from '../world/collision';
import { Explored } from '../world/Explored';
import { mix32, Rng } from '../world/rng';
import { WorldGen } from '../world/WorldGen';
import type { TileWorld } from '../world/TileWorld';
import { ARENA_BOSS, QUEST_KINDS, type Site, type SiteKind } from '../world/siteLayout';
import { Chests } from '../systems/Chests';
import { Dungeons } from '../systems/Dungeons';
import { Ambient } from '../systems/Ambient';
import { Harvest } from '../systems/Harvest';
import { themeForBiome } from '../world/dungeon';
import { nearestInteractable, type Interactable } from '../systems/interact';
import { SiteManager, villageName } from '../systems/SiteManager';
import { buy, sell, stockFor } from '../systems/trade';
import { WorldChanges } from '../systems/WorldChanges';
import { BossFight } from '../systems/BossFight';
import { QuestDirector, type CustomTalk, type QuestTarget } from '../systems/QuestDirector';
import { QuestState } from '../systems/QuestState';
import { darkness, DAY_SECONDS, hourAt, spawnMultiplier, weatherAt } from '../systems/dayNight';
import type { SkyState } from '../ui/SkyOverlay';
import { MapCache, MAP_SIDE, MAP_STEP } from '../world/MapCache';
import type { MapMarker, MapWorld } from '../ui/MapPanel';
import type { GameSave } from '../systems/save/saveFormat';
import {
  applyChanges,
  applyExplored,
  applyHero,
  applyQuests,
  exploredToSave,
  heroToSave,
  sideToSave,
} from '../systems/save/snapshot';
import { Npc } from '../entities/Npc';

/** Радиус открытия тумана вокруг героя (в тайлах). */
const REVEAL_RADIUS = 11;
const AUTOSAVE_SECONDS = 60;
/** Сообщения, на которые звучит короткая мелодия. */
const QUEST_JINGLES = new Set([
  'quest.accepted',
  'quest.done',
  'quest.shard',
  'quest.readyBack',
  'boss.down',
  'toast.bossDown',
]);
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
const QUEST_KIND_SET: ReadonlySet<SiteKind> = new Set(QUEST_KINDS);

export class GameScene extends Phaser.Scene {
  private ctx!: GameContext;
  private player!: Player;
  private view!: WorldView;
  private lastTile = { x: Number.NaN, y: Number.NaN };
  /** Цель движения мышью в координатах мира. */
  private walkTarget: Vec2 | null = null;
  /** Моб, по которому кликнули мышью: идём к нему и бьём. */
  private engage: Mob | null = null;
  private mobs!: MobManager;
  private combat!: CombatSystem;
  private rng!: Rng;
  private effects!: Effects;
  private ambient!: Ambient;
  private campfire!: Phaser.GameObjects.Sprite;
  private respawnPoint: Vec2 = { x: 0, y: 0 };
  /** Ближайшая цель для кнопки действия и её подсказка. */
  private focus: Interactable | null = null;
  private focusKey = '';
  readonly changes = new WorldChanges();
  /** Метки игрока на карте поверхности (меняются на месте: на массив ссылаются карта и мини-карта). */
  readonly pins: MapPin[] = [];
  private chests!: Chests;
  private harvest!: Harvest;
  private sites!: SiteManager;
  private dungeons!: Dungeons;
  private ads!: AdPacer;
  /** Когда рекламщик платил в последний раз, с. */
  private adGoldAt = -Infinity;
  /** Когда искали в золе в последний раз, с. */
  private adAshAt = -Infinity;
  /** Туман поверхности (пока герой в подземелье). */
  private surfaceExplored!: Explored;
  world!: WorldInfo;
  hero!: HeroState;
  readonly quests = new QuestState();
  director!: QuestDirector;
  bossFight!: BossFight;
  private mentor!: Npc;
  /** Игровое время с начала игры, с (сутки и погода). */
  gameTime = 0;
  /** Сводки чанков для полноэкранной карты. */
  readonly mapCache = new MapCache();
  private autosaveAcc = 0;

  constructor() {
    super('Game');
  }

  create(): void {
    this.ctx = getContext(this);
    const gen = new WorldGen(this.ctx.seed);
    const store = new ChunkStore(gen);
    store.onGenerated = (c) => this.mapCache.add(c);
    this.surfaceExplored = new Explored();
    this.world = { gen, store, tiles: store, explored: this.surfaceExplored, playerTile: { ...gen.spawn } };
    this.view = new WorldView(this, store);
    this.harvest = new Harvest(
      {
        objectAt: (x, y) => store.objectAt(x, y),
        setObject: (x, y, id) => {
          store.setObject(x, y, id);
          this.view.setObject(x, y, id);
        },
      },
      () => this.gameTime,
      (table, x, y) => {
        this.effects.puff(x, y, 0.6);
        this.ctx.audio.play('chest');
        this.combat.dropLoot(table, x, y);
      },
    );
    store.patch = (c) => this.harvest.patch(c);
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

    // Продолжение: состояние из сохранения, мир — из seed
    // Сцена переиспользуется между играми: метки и изменения мира прошлой игры убираем
    this.pins.length = 0;
    applyChanges(this.changes, [], [], []);
    const saved = this.ctx.resume;
    let start = this.respawnPoint;
    if (saved) {
      applyHero(this.hero, saved.hero);
      applyChanges(this.changes, saved.chests, saved.bosses, saved.villages);
      applyQuests(this.quests, saved.main, saved.shards, saved.side, saved.tracked);
      applyExplored(this.surfaceExplored, saved.explored);
      this.harvest.load(saved.harvest);
      this.pins.splice(0, this.pins.length, ...saved.pins.map((p) => ({ ...p })));
      this.respawnPoint = saved.respawn;
      this.gameTime = saved.time;
      start = saved.pos;
      this.world.playerTile = { x: Math.floor(start.x / TILE), y: Math.floor(start.y / TILE) };
    }
    this.player = new Player(this, start.x, start.y);
    this.mobs = new MobManager(this, store, this.rng);
    this.mobs.uiUnit = () => this.ctx.dpr * this.ctx.uiScale;
    this.ads = new AdPacer(this.time.now / 1000);
    this.effects = new Effects(this);
    this.ambient = new Ambient(this, this.rng, (tx, ty) => this.world.tiles.biomeAt(tx, ty));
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
    this.combat.onSound = (s) => this.ctx.audio.play(s);
    this.combat.onMobKilled = (m) => {
      if (this.dungeons.onKilled(m)) this.notify('toast.bossDown');
      const boss = this.bossFight.onKilled(m);
      if (boss) {
        this.ctx.saves.request();
        this.changes.defeatedBosses.add(boss);
        this.notify('boss.down', { name: `mob.${m.def.id}` });
        this.director.onBossKilled(boss);
      }
      this.director.onKill(m.def.id, m.tag);
    };
    this.chests = new Chests(this, this.changes, (table, x, y) => {
      this.effects.puff(x, y, 0.8);
      this.ctx.audio.play('chest');
      // Квестовый сундук: предмет сразу в сумку
      if (table.startsWith('quest:')) {
        const item = table.slice(6);
        this.hero.addItem(item);
        this.notify('quest.found', { name: `item.${item}` });
        return;
      }
      this.combat.dropLoot(table, x, y);
      this.notify('toast.chestOpened');
      this.ctx.saves.request();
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
      windup: () => this.ctx.audio.play('telegraph'),
    });
    this.dungeons = new Dungeons(this.ctx.seed, this.changes);
    this.sites = new SiteManager(this, gen.sites, this.ctx.seed, this.changes, this.chests, this.rng, {
      talk: (npc, site) => this.talk(npc, site),
      enterDungeon: (site) => this.enterDungeon(site),
      bless: (toast) => {
        this.hero.restore();
        this.effects.puff(this.player.x, this.player.cy, 1.2);
        this.notify(toast);
      },
      spawnGuards: (mob, x, y, tag) => this.spawnGuards(mob, x, y, tag),
      enterVillage: (site) => {
        this.notify('village.welcome', { name: villageName(this.ctx.seed, site) });
        this.director.onEnterVillage();
        this.ctx.saves.request();
      },
      arm: (site, id, spot) => this.bossFight.arm(site, id, spot),
      disarm: (site) => this.bossFight.disarm(site),
      monolith: () => this.director.monolith(),
      extras: (site) => this.director.extras(site),
      hour: () => this.hour,
    });
    this.mobs.isSafe = (x, y) => !this.dungeons.current && this.sites.isSafe(x, y);
    if (this.quests.main === 'done') this.sites.breakMonolith();
    // Автосохранение после значимого прогресса
    const saves = this.ctx.saves;
    this.quests.changed.on(() => saves.request());
    this.hero.leveledUp.on((lv) => {
      saves.request();
      this.ctx.audio.play('levelup');
      this.notify('toast.levelUp', { n: lv });
      this.effects.puff(this.player.x, this.player.cy, 1.4);
    });

    this.setupKeyboard();
    this.applyZoom();
    this.events.on(Phaser.Scenes.Events.POST_UPDATE, this.postStep, this);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.applyZoom, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.applyZoom, this);
      this.events.off(Phaser.Scenes.Events.POST_UPDATE, this.postStep, this);
      this.view.destroy();
      this.mobs.destroy();
      this.ambient.destroy();
      this.sites.clear();
      this.chests.remove();
      this.bossFight.destroy();
      if (saves.gameSource) void saves.flush();
      saves.gameSource = null;
    });
    saves.gameSource = () => this.snapshot();
    saves.request();

    // Видимые чанки строятся сразу, чтобы первый кадр был без дыр
    this.view.update(this.cameras.main.worldView, Infinity);
    this.onTileChanged();
    // Игрок может играть: сообщаем площадке
    this.ctx.platform.gameReady();
  }

  /** Сообщение в ленту интерфейса. Параметр name — ключ i18n, переводится здесь. */
  notify(key: string, params?: Record<string, string | number>): void {
    if (QUEST_JINGLES.has(key)) this.ctx.audio.play('quest');
    const p = params ? { ...params } : undefined;
    if (p && typeof p.name === 'string') p.name = t(p.name);
    this.events.emit('toast', t(key, p));
  }

  private setupKeyboard(): void {
    const kb = this.input.keyboard;
    if (!kb) return;
    const K = Phaser.Input.Keyboard.KeyCodes;
    const hub = this.ctx.input;
    // Клавиши берутся из настроек управления; стрелки всегда двигают героя
    kb.on('keydown', (e: KeyboardEvent) => {
      hub.setScheme('keyboard');
      hub.held.add(e.code);
      if (e.repeat) return;
      const b = hub.bindings;
      if (matches(b, 'attack', e.code)) hub.press('attack');
      else if (matches(b, 'action', e.code)) hub.press('action');
      else if (matches(b, 'dodge', e.code)) hub.press('dodge');
      else if (matches(b, 'quick', e.code)) hub.press('quick');
    });
    kb.on('keyup', (e: KeyboardEvent) => hub.held.delete(e.code));
    // Esc не перехватываем (без preventDefault)
    kb.removeCapture(K.ESC);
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
      // Перемотка суток на 3 часа
      kb.addKey(K.H).on('down', () => {
        this.gameTime += DAY_SECONDS / 8;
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
    const p = this.freeSpotNear(x, y);
    this.player.setPosition(p.x, p.y);
    this.walkTarget = null;
    this.engage = null;
  }

  /** Свободное место рядом: сначала мелкий поиск, потом по тайлам подальше. */
  private freeSpotNear(x: number, y: number): Vec2 {
    const blocked = (tx: number, ty: number) => this.world.tiles.solidAt(tx, ty);
    const box = { x, y, w: Player.BOX_W, h: Player.BOX_H };
    return (
      findFreeSpot(box, TILE, blocked, 3 * TILE, 1) ??
      findFreeSpot(box, TILE, blocked, 40 * TILE, TILE / 2) ?? { x, y }
    );
  }

  /** Страховка от застревания: герой оказался внутри препятствия — выталкиваем. */
  private unstick(): void {
    const blocked = (tx: number, ty: number) => this.world.tiles.solidAt(tx, ty);
    const box = { x: this.player.x, y: this.player.y, w: Player.BOX_W, h: Player.BOX_H };
    if (!boxBlocked(box, TILE, blocked)) return;
    const p = this.freeSpotNear(box.x, box.y);
    this.player.setPosition(p.x, p.y);
    this.walkTarget = null;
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
    this.gameTime += dt;
    if (!this.dungeons.current) this.harvest.update(dt);
    this.mobs.danger = this.dungeons.current ? 1 : spawnMultiplier(this.hour);
    this.ctx.audio.setTrack(
      this.bossFight.active
        ? 'boss'
        : this.dungeons.current
          ? 'dungeon'
          : darkness(this.hour) > 0.5
            ? 'night'
            : 'day',
    );
    // Страховка: раз в минуту, даже если ничего значимого не случилось
    this.autosaveAcc += dt;
    if (this.autosaveAcc >= AUTOSAVE_SECONDS) {
      this.autosaveAcc = 0;
      this.ctx.saves.request();
    }

    const down = (a: 'up' | 'down' | 'left' | 'right') => {
      for (const code of input.held) if (matches(input.bindings, a, code)) return true;
      return false;
    };
    input.keys = keyboardVector(down('left'), down('right'), down('up'), down('down'));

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
    for (const id of this.hero.tickBuffs(dt)) this.notify('toast.buffEnd', { name: `item.${id}` });
    this.player.moveMul = this.hero.speedMul();
    const vel = this.player.tick(dt, move);
    if (!dead) {
      this.unstick();
      const store = this.world.tiles;
      const next = moveBox(
        { x: this.player.x, y: this.player.y, w: Player.BOX_W, h: Player.BOX_H },
        vel.x * dt,
        vel.y * dt,
        TILE,
        (tx, ty) => store.solidAt(tx, ty),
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
      const blocked = (tx: number, ty: number) => this.world.tiles.solidAt(tx, ty);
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
    this.ctx.audio.play('dodge');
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
    if (r === 'ok') {
      this.ctx.audio.play('heal');
      const buff = GAME_DATA.items.get(id)?.use?.buff;
      if (buff) this.notify('toast.buff', { name: `item.${id}`, n: buff.duration });
      else this.notify('toast.used', { name: `item.${id}` });
    } else if (r === 'full') this.notify('toast.hpFull');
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
        this.walkTarget = null;
        this.engage = null;
        this.events.emit('talk', { npcId: 'campfire', dialogueId: 'campfire', site: null, village: '' });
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
    return [
      mentor,
      fire,
      ...this.sites.interactables(),
      ...this.chests.interactables(),
      ...this.harvest.interactables(this.player.x, this.player.y),
    ];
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

  /** Товары торговца: свой список у жителя (ведьма) или общий деревенский. */
  tradeStock(site: Site, npcId: string): string[] {
    const own = GAME_DATA.npcs.get(npcId);
    const trader = own?.stock.length ? own : [...GAME_DATA.npcs.values()].find((n) => n.role === 'trader');
    return trader ? stockFor(this.ctx.seed, site.id, trader.stock) : [];
  }

  buyItem(id: string): void {
    const def = GAME_DATA.items.get(id);
    if (!def) return;
    const r = buy(this.hero, def);
    if (r === 'ok') this.ctx.audio.play('coin');
    this.notify(r === 'ok' ? 'trade.bought' : 'trade.noGold', { name: `item.${id}` });
  }

  sellItem(id: string): void {
    const def = GAME_DATA.items.get(id);
    if (def && sell(this.hero, def) === 'ok') {
      this.ctx.audio.play('coin');
      this.notify('trade.sold', { name: `item.${id}` });
    }
  }

  /** Час суток 0–24. */
  get hour(): number {
    return hourAt(this.gameTime);
  }

  /** Ночь и погода для неба; в подземелье всегда полумрак и без погоды. */
  sky(): SkyState {
    const cam = this.cameras.main;
    const light = {
      x: (this.player.x - cam.worldView.x) * cam.zoom,
      y: (this.player.cy - cam.worldView.y) * cam.zoom,
    };
    if (this.dungeons.current) return { dark: 0.6, weather: 'clear', light };
    return { dark: darkness(this.hour), weather: weatherAt(this.ctx.seed, this.gameTime), light };
  }

  /** Данные для полноэкранной карты: поверхность (сводки чанков) или подземелье. */
  mapWorld(): MapWorld {
    const me = { x: Math.floor(this.player.x / TILE), y: Math.floor(this.player.y / TILE) };
    const markers: MapMarker[] = [];
    const visit = this.dungeons.current;
    if (visit) {
      const st = visit.store;
      const ex = this.world.explored;
      markers.push({ ...me, kind: 'player' });
      return {
        step: 0.5,
        center: me,
        markers,
        ensure: () => false,
        sample: (tx, ty) => {
          if (!ex.isExplored(tx, ty)) return -1;
          const o = st.objectAt(tx, ty);
          return o >= 0 ? o : st.groundAt(tx, ty);
        },
      };
    }
    const plan = this.world.gen.sites;
    // Открытые места (клады не выдаём)
    for (const site of plan.sites) {
      if (site.kind === 'village' || site.kind === 'treasure' || QUEST_KIND_SET.has(site.kind)) continue;
      if (!this.surfaceExplored.isExplored(site.x, site.y)) continue;
      markers.push({ x: site.x, y: site.y, kind: site.kind === 'dungeon' ? 'dungeon' : 'poi' });
    }
    for (const id of this.changes.visitedVillages) {
      const v = plan.sites[id];
      if (v) markers.push({ x: v.x, y: v.y, kind: 'village' });
    }
    // Арены видны, только если их место открыто
    for (const [kind, site] of plan.quest) {
      if (!this.surfaceExplored.isExplored(site.x, site.y)) continue;
      const boss = ARENA_BOSS[kind];
      if (kind === 'monolith') markers.push({ x: site.x, y: site.y, kind: 'monolith' });
      else
        markers.push({
          x: site.x,
          y: site.y,
          kind: this.changes.defeatedBosses.has(boss) ? 'arenaDone' : 'arena',
        });
    }
    const target = this.questTarget();
    if (target && Number.isFinite(target.x))
      markers.push({ x: target.x / TILE, y: target.y / TILE, kind: 'target' });
    markers.push({ ...me, kind: 'player' });
    const ex = this.surfaceExplored;
    const missing = new Set<number>();
    const store = this.world.store;
    return {
      step: MAP_STEP,
      center: me,
      markers,
      pins: this.pins,
      pinsChanged: () => this.ctx.saves.request(),
      sample: (tx, ty) => {
        if (!ex.isExplored(tx, ty)) return -1;
        const cx = tileToChunk(tx);
        const cy = tileToChunk(ty);
        const s = this.mapCache.get(cx, cy);
        if (!s) {
          missing.add(cx * 1024 + cy);
          return -1;
        }
        const lx = Math.floor((tx - cx * CHUNK) / MAP_STEP);
        const ly = Math.floor((ty - cy * CHUNK) / MAP_STEP);
        return s[ly * MAP_SIDE + lx] ?? -1;
      },
      // Сводки чанков из сохранения: догенерировать с бюджетом времени на кадр
      ensure: (budgetMs) => {
        if (missing.size === 0) return false;
        const t0 = performance.now();
        let added = false;
        for (const k of missing) {
          missing.delete(k);
          store.get(Math.floor(k / 1024), k % 1024);
          added = true;
          if (performance.now() - t0 > budgetMs) break;
        }
        return added;
      },
    };
  }

  /** Метки для мини-карты; в подземелье их нет. */
  surfacePins(): MapPin[] | null {
    return this.dungeons.current ? null : this.pins;
  }

  /** Снимок для сохранения: seed и изменения относительно него. */
  snapshot(): GameSave {
    // В подземелье сохраняемся у входа: подземелье пересоздаётся из seed
    const pos = this.dungeons.current?.back ?? { x: this.player.x, y: this.player.y };
    const q = this.quests;
    return {
      seed: this.ctx.seed,
      seedText: this.ctx.seedText,
      name: this.ctx.heroName,
      time: Math.round(this.gameTime * 10) / 10,
      pos: { x: Math.round(pos.x), y: Math.round(pos.y) },
      respawn: { x: Math.round(this.respawnPoint.x), y: Math.round(this.respawnPoint.y) },
      hero: heroToSave(this.hero),
      main: q.main,
      shards: [...q.shards],
      tracked: q.tracked,
      side: sideToSave(q),
      chests: [...this.changes.openedChests],
      bosses: [...this.changes.defeatedBosses],
      villages: [...this.changes.visitedVillages],
      explored: exploredToSave(this.surfaceExplored),
      harvest: this.harvest.toSave(),
      pins: this.pins.map((p) => ({ ...p })),
    };
  }

  /** Отдых в трактире: полное здоровье и новая точка возрождения. */
  innRest(site: Site): void {
    this.hero.restore();
    const inn = this.sites.innOf(site);
    if (inn) this.respawnPoint = inn;
    this.notify('toast.innRest');
    this.ctx.saves.request();
    this.maybeInterstitial();
  }

  /** Отдых у костра: здоровье и точка возрождения. */
  private campfireRest(): void {
    this.hero.restore();
    this.respawnPoint = { x: this.campfire.x, y: this.campfire.y + TILE * 1.5 };
    this.notify('toast.rested');
    this.ctx.saves.request();
  }

  /**
   * Отдых у костра идёт через рекламу; после просмотра — благословение.
   * Если реклама недоступна, отдых всё равно засчитывается: игра не зависит от рекламы.
   */
  async adBlessing(): Promise<void> {
    const ok = await this.ctx.platform.showRewarded();
    this.campfireRest();
    if (!ok) {
      this.notify('toast.adNone');
      return;
    }
    const b = AD_BLESSING;
    this.hero.addBuff(b.id, 'damage', b.damage, b.duration);
    this.hero.addBuff(b.id, 'armor', b.armor, b.duration);
    this.ctx.audio.play('heal');
    this.notify('toast.adBlessing');
  }

  /** Поиск в золе за рекламу: золото, зелье или опыт, не чаще раза в AD_ASH_COOLDOWN секунд. */
  async adAsh(): Promise<void> {
    const wait = Math.ceil(this.adAshAt + AD_ASH_COOLDOWN - this.time.now / 1000);
    if (wait > 0) {
      this.notify('toast.ashLater', { n: wait });
      return;
    }
    const ok = await this.ctx.platform.showRewarded();
    if (!ok) {
      this.notify('toast.adNone');
      return;
    }
    this.adAshAt = this.time.now / 1000;
    const r = ashReward(this.rng.int(0, 2), this.hero.level);
    if (r.kind === 'gold') {
      this.hero.addGold(r.n);
      this.ctx.audio.play('coin');
      this.notify('toast.ashGold', { n: r.n });
    } else if (r.kind === 'item') {
      this.hero.addItem(r.id);
      this.ctx.audio.play('chest');
      this.notify('toast.ashItem', { name: `item.${r.id}` });
    } else {
      this.hero.addXp(r.n);
      this.notify('toast.ashXp', { n: r.n });
    }
    this.ctx.saves.request();
  }

  /** Рекламщик: золото за просмотр, не чаще раза в AD_GOLD_COOLDOWN секунд. */
  async adGold(): Promise<void> {
    const now = this.time.now / 1000;
    const wait = Math.ceil(this.adGoldAt + AD_GOLD_COOLDOWN - now);
    if (wait > 0) {
      this.notify('toast.adLater', { n: wait });
      return;
    }
    const ok = await this.ctx.platform.showRewarded();
    if (!ok) {
      this.notify('toast.adNone');
      return;
    }
    this.adGoldAt = this.time.now / 1000;
    const n = adGoldReward(this.hero.level);
    this.hero.addGold(n);
    this.ctx.audio.play('coin');
    this.notify('toast.adGold', { n });
    this.ctx.saves.request();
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
    const theme = themeForBiome(this.world.gen.terrain(site.x, site.y).biome);
    const visit = this.dungeons.enter(site, { x: this.player.x, y: this.player.y + TILE }, theme);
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
    this.notify(`toast.dungeon.${theme}`);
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
    this.ctx.saves.request();
    if (!silent) this.maybeInterstitial();
  }

  /** Межстраничная реклама в естественной паузе (выход из подземелья, возрождение у костра). */
  private maybeInterstitial(): void {
    const now = this.time.now / 1000;
    const danger =
      Boolean(this.bossFight.active) || this.mobs.nearest(this.player.x, this.player.cy, 8 * TILE) !== null;
    if (!this.ads.canShow(now, danger)) return;
    this.ads.shown(now);
    void this.ctx.platform.showInterstitial();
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
    this.hero.clearBuffs();
    this.walkTarget = null;
    this.engage = null;
    this.time.delayedCall(DEATH_SCREEN_DELAY, () => this.events.emit('player-died'));
  }

  /**
   * Возрождение: у костра (с потерей части золота) или на месте (после рекламы).
   * keepGold — у костра без потери золота (после рекламы). Прогресс не теряется.
   */
  respawn(here: boolean, keepGold = false): void {
    if (!this.player.dead) return;
    if (here) {
      this.player.revive(this.player.x, this.player.y);
      this.player.grantInvuln(2.5);
    } else {
      const lost = keepGold ? 0 : this.hero.gold - goldAfterDeath(this.hero.gold);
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
    this.ctx.saves.request();
    if (!here && !keepGold) this.maybeInterstitial();
  }

  /** После обновления: визуал героя, камера, догрузка чанков. */
  private postStep(): void {
    this.player.syncVisuals();
    this.updateCamera();
    this.view.update(this.cameras.main.worldView, 4);
    this.ambient.update(
      Math.min(this.game.loop.delta, 100) / 1000,
      this.cameras.main.worldView,
      this.hour,
      !!this.dungeons.current || !!this.bossFight.active,
    );
    const tx = Math.floor(this.player.x / TILE);
    const ty = Math.floor((this.player.y - 2) / TILE);
    if (tx !== this.lastTile.x || ty !== this.lastTile.y) {
      this.lastTile = { x: tx, y: ty };
      this.onTileChanged();
    }
  }

  private onTileChanged(): void {
    const tx = Math.floor(this.player.x / TILE);
    const ty = Math.floor((this.player.y - 2) / TILE);
    this.world.playerTile = { x: tx, y: ty };
    this.world.explored.reveal(tx, ty, REVEAL_RADIUS);
    this.events.emit('player-tile', tx, ty);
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
