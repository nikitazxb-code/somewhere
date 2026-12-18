import { GAME_DATA } from '../data/gameData';
import { DialogSession, type DialogView } from '../systems/dialog';
import { DialogPanel } from '../ui/DialogPanel';
import { TradePanel } from '../ui/TradePanel';
import { BossBar } from '../ui/BossBar';
import { JournalPanel } from '../ui/JournalPanel';
import { QuestTracker } from '../ui/QuestTracker';
import { MapPanel } from '../ui/MapPanel';
import { SkyOverlay } from '../ui/SkyOverlay';
import { MenuPanel, type MenuRow } from '../ui/MenuPanel';
import { SettingsScreen } from '../ui/settingsMenu';
import { matches } from '../input/keyBindings';
import { keyText } from '../systems/settings';
import { TILE } from '../art/tiles';
import type { TalkRequest } from './GameScene';
import type { CustomTalk } from '../systems/QuestDirector';
import Phaser from 'phaser';
import { css } from '../art/palette';
import type { InputScheme } from '../input/InputHub';
import { getContext, type GameContext } from '../systems/context';
import { DEBUG } from '../systems/debug';
import { t } from '../systems/I18n';
import { DeathPanel } from '../ui/DeathPanel';
import { UI_FONT } from '../ui/font';
import { Hud } from '../ui/Hud';
import { InventoryPanel } from '../ui/InventoryPanel';
import { PerkPanel } from '../ui/PerkPanel';
import { TopBar, type TopBarAction } from '../ui/TopBar';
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
  private topBar!: TopBar;
  private inventory!: InventoryPanel;
  private dialog!: DialogPanel;
  private trade!: TradePanel;
  private journal!: JournalPanel;
  private pause!: MenuPanel;
  private pauseScreen: 'pause' | 'settings' = 'pause';
  private settings!: SettingsScreen;
  private map!: MapPanel;
  private sky!: SkyOverlay;
  private mmRect = { x: 0, y: 0, size: 0 };
  private tracker!: QuestTracker;
  private bossBar!: BossBar;
  private bossMob: { hp: number; def: { hp: number }; dead: boolean } | null = null;
  private targetAcc = 0;
  private talkSession: DialogSession | null = null;
  private talkReq: TalkRequest | null = null;
  /** Разговор о поручении, собранный кодом (вместо дерева из данных). */
  private custom: CustomTalk | null = null;
  private perks!: PerkPanel;
  /** Указатель, который нажал кнопку верхнего ряда. */
  private topBarPointer: number | null = null;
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
    this.topBar = new TopBar(this, game.hero);
    this.inventory = new InventoryPanel(this, game.hero, {
      use: (id) => game.useItem(id),
      notify: (key, params) => game.notify(key, params),
      close: () => this.closeModal(),
    });
    this.perks = new PerkPanel(this, game.hero, {
      chosen: (id) => this.onPerkChosen(id),
      close: () => this.closeModal(),
    });
    this.dialog = new DialogPanel(this, { choose: (i) => this.onDialogChoose(i) });
    this.trade = new TradePanel(this, game.hero, {
      buy: (id) => game.buyItem(id),
      sell: (id) => game.sellItem(id),
      close: () => this.closeModal(),
    });
    this.journal = new JournalPanel(this, game.quests, {
      track: (key) => {
        game.quests.tracked = key;
        game.quests.changed.emit();
      },
      close: () => this.closeModal(),
    });
    this.sky = new SkyOverlay(this);
    this.tracker = new QuestTracker(this);
    this.pause = new MenuPanel(this, {
      select: (id) => this.onPauseSelect(id),
      step: (id, dir) => this.onSettingStep(id, dir),
      close: () => this.onPauseSelect('back'),
    });
    this.settings = new SettingsScreen(this.ctx, this.pause, {
      back: () => this.showPause(),
      langChanged: () => {
        // Новый язык: интерфейс собирается заново, мир продолжает идти
        void this.ctx.saves.flush();
        this.closeModal();
        this.scene.restart();
      },
      uiChanged: () => {
        this.layout();
        this.settings.open(true);
      },
      changed: () => this.game.events.emit('settings-changed'),
    });
    this.map = new MapPanel(this, { close: () => this.closeModal() });
    this.bossBar = new BossBar(this);
    const offBossStart = game.bossFight.started.on((m) => {
      this.bossMob = m;
      this.bossBar.show(t(`mob.${m.def.id}`));
      this.hint.setVisible(false);
    });
    const offBossEnd = game.bossFight.ended.on(() => {
      this.bossMob = null;
      this.bossBar.setVisible(false);
    });
    const offLevel = game.hero.leveledUp.on(() => {
      game.notify(this.ctx.input.scheme === 'touch' ? 'toast.perkHintTouch' : 'toast.perkHint');
    });
    this.hint = this.makeText(14).setOrigin(0.5, 0).setAlpha(0.95);
    this.toast = this.makeText(15).setOrigin(0.5, 0.5).setVisible(false);
    if (DEBUG) this.debugText = this.makeText(12).setOrigin(0, 0).setColor(css('uiAccent'));

    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.onDown, this);
    this.input.on(Phaser.Input.Events.POINTER_MOVE, this.onMove, this);
    this.input.on(Phaser.Input.Events.POINTER_UP, this.onUp, this);
    this.input.on(Phaser.Input.Events.POINTER_UP_OUTSIDE, this.onUp, this);
    this.input.on(
      Phaser.Input.Events.POINTER_WHEEL,
      (p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number) => {
        if (this.map.visible) this.map.wheel(dy, p.x, p.y);
        else if (this.pause.visible) this.pause.wheel(dy);
      },
    );
    this.input.on(Phaser.Input.Events.GAME_OUT, () => {
      hub.mouseHeld = false;
    });

    const unsub = hub.schemeChanged.on((s) => this.onScheme(s));
    this.minimap = new Minimap(this, game.world.store, game.world.explored);
    this.minimap.setPins(game.surfacePins());
    const onTile = (tx: number, ty: number) => this.minimap.redraw(tx, ty);
    game.events.on('player-tile', onTile);
    this.minimap.redraw(game.world.playerTile.x, game.world.playerTile.y);
    const onToast = (text: string) => this.pushFeed(text);
    game.events.on('toast', onToast);
    const onTalk = (req: TalkRequest) => this.openTalk(req);
    game.events.on('talk', onTalk);
    const onWorld = () => {
      this.minimap.setWorld(game.world.tiles, game.world.explored);
      this.minimap.setPins(game.surfacePins());
      this.minimap.redraw(game.world.playerTile.x, game.world.playerTile.y);
    };
    game.events.on('world-changed', onWorld);
    const onDied = () => {
      this.closeModal();
      this.controls.setVisible(false);
      this.topBar.setVisible(false);
      this.death.setVisible(true);
    };
    const onRespawned = () => {
      this.death.setVisible(false);
      this.topBar.setVisible(true);
      this.controls.setVisible(this.ctx.input.scheme === 'touch');
    };
    game.events.on('player-died', onDied);
    game.events.on('player-respawned', onRespawned);
    // Клавиатура на экране смерти: Enter, Пробел или E — очнуться у костра
    this.input.keyboard?.on('keydown', (e: KeyboardEvent) => this.onKey(e));

    this.layout();
    this.onScheme(hub.scheme);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.layout, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      unsub();
      offLevel();
      offBossStart();
      offBossEnd();
      game.events.off('toast', onToast);
      game.events.off('talk', onTalk);
      game.events.off('world-changed', onWorld);
      game.events.off('player-died', onDied);
      game.events.off('player-respawned', onRespawned);
      game.events.off('player-tile', onTile);
      this.scale.off(Phaser.Scale.Events.RESIZE, this.layout, this);
    });
  }

  /** Стрелка цели, метка на мини-карте и полоса босса. */
  private updateQuestUi(delta: number): void {
    const game = this.game2;
    const m = this.bossMob;
    if (m && !m.dead) this.bossBar.update(m.hp / m.def.hp);
    this.targetAcc += delta;
    if (this.targetAcc < 120) return;
    this.targetAcc = 0;
    const target = game.questTarget();
    const hero = game.heroPos;
    this.tracker.setVisible(!this.modalOpen && !this.death.visible);
    this.tracker.update(target, hero);
    const tile =
      target && Number.isFinite(target.x)
        ? { x: Math.floor(target.x / TILE), y: Math.floor(target.y / TILE) }
        : null;
    if (this.minimap.setTarget(tile)) this.minimap.redraw(game.world.playerTile.x, game.world.playerTile.y);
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
    this.mmRect = mm;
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
    this.controls.layout(w, h, this.unit, this.safe);
    this.hud.layout(this.unit, this.safe);
    this.topBar.layout(Math.round(this.safe.left + 10 * u), Math.round(this.hud.bottom + 8 * u), u);
    this.debugText?.setPosition(Math.round(this.safe.left + 8 * u), Math.round(this.topBar.bottom + 8 * u));
    this.death.layout(w, h, this.unit);
    this.inventory.layout(w, h, u, this.safe);
    this.dialog.layout(w, h, u, this.safe);
    this.trade.layout(w, h, u, this.safe);
    this.journal.layout(w, h, u, this.safe);
    this.pause.layout(w, h, u, this.safe);
    this.map.layout(w, h, u, this.safe);
    this.tracker.layout(
      Math.round(this.safe.left + 12 * u),
      Math.round(this.topBar.bottom + 22 * u),
      u,
      Math.min(360 * u, mm.x - this.safe.left - 24 * u),
    );
    // Полоса босса сверху между HUD и мини-картой, а если тесно — под ними
    const hudRight = this.hud.right + 16 * u;
    const gap = mm.x - 16 * u - hudRight;
    if (gap >= 200 * u) {
      const bw = Math.min(420 * u, gap);
      this.bossBar.layout(Math.round(hudRight + gap / 2), Math.round(this.safe.top + 8 * u), bw, u);
    } else {
      const top = Math.max(mm.y + mm.size, this.topBar.bottom + 44 * u) + 6 * u;
      const bw = Math.min(420 * u, w - this.safe.left - this.safe.right - 48 * u);
      this.bossBar.layout(Math.round(w / 2), Math.round(top), bw, u);
    }
    if (this.debugText) this.debugText.setY(Math.round(this.topBar.bottom + 44 * u));
    this.perks.layout(w, h, u, this.safe);
  }

  /** Подписи клавиш на кнопках верхнего ряда — только при клавиатуре и мыши. */
  private updateKeyHints(s: InputScheme): void {
    const b = this.ctx.input.bindings;
    this.topBar.setKeyHints(
      s === 'touch'
        ? {}
        : {
            inventory: keyText(b.inventory),
            journal: keyText(b.journal),
            quick: keyText(b.quick),
            perk: keyText(b.perks),
            pause: keyText('Escape'),
          },
    );
  }

  private onScheme(s: InputScheme): void {
    this.updateKeyHints(s);
    this.controls.setVisible(s === 'touch' && !this.death.visible && !this.modalOpen);
    this.hint
      .setText(t(`hint.${s}`))
      .setAlpha(0.95)
      .setVisible(this.ctx.saves.file.settings.hints);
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
    const modal = this.modal;
    if (modal) {
      hub.setScheme(p.wasTouch ? 'touch' : 'mouse');
      if (modal === this.map) this.map.down(p.x, p.y, p.id);
      else modal.down(p.x, p.y);
      return;
    }
    // Касание мини-карты открывает полную карту
    const mm = this.mmRect;
    if (!this.death.visible && p.x >= mm.x && p.y >= mm.y && p.x <= mm.x + mm.size && p.y <= mm.y + mm.size) {
      hub.setScheme(p.wasTouch ? 'touch' : 'mouse');
      this.openModal('map');
      return;
    }
    if (!this.death.visible && this.topBarPointer === null && this.topBar.down(p.x, p.y)) {
      this.topBarPointer = p.id;
      if (p.wasTouch) hub.setScheme('touch');
      return;
    }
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
    if (this.map.visible) {
      this.map.move(p.x, p.y, p.id);
      return;
    }
    if (this.pause.visible) {
      if (p.isDown) this.pause.move(p.x, p.y);
      return;
    }
    if (this.inventory.visible && this.modal === this.inventory) {
      if (!p.wasTouch) this.inventory.move(p.x, p.y);
      return;
    }
    if (p.wasTouch) {
      this.controls.handleMove(p);
      return;
    }
    hub.mouseScreen = { x: p.x, y: p.y };
    hub.aimScreen = { x: p.x, y: p.y };
  }

  private onUp(p: Phaser.Input.Pointer): void {
    const modal = this.modal;
    if (modal) {
      if (modal === this.map) this.map.up(p.x, p.y, p.id);
      else modal.up(p.x, p.y);
      this.ctx.input.mouseHeld = false;
      return;
    }
    if (this.topBarPointer === p.id) {
      this.topBarPointer = null;
      const a = this.topBar.up(p.x, p.y);
      if (a) this.onTopBar(a);
      return;
    }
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

  /** Открытое модальное окно (оно забирает весь ввод). */
  private get modal():
    InventoryPanel | PerkPanel | DialogPanel | TradePanel | JournalPanel | MenuPanel | MapPanel | null {
    if (this.map.visible) return this.map;
    if (this.pause.visible) return this.pause;
    if (this.journal.visible) return this.journal;
    if (this.trade.visible) return this.trade;
    if (this.dialog.visible) return this.dialog;
    if (this.perks.visible) return this.perks;
    if (this.inventory.visible) return this.inventory;
    return null;
  }

  private get modalOpen(): boolean {
    return this.modal !== null;
  }

  private onKey(e: KeyboardEvent): void {
    if (this.death.visible) {
      if (e.code === 'Enter' || e.code === 'Space' || matches(this.ctx.input.bindings, 'action', e.code))
        this.choose('campfire');
      return;
    }
    if (this.pause.visible) {
      if (this.pauseScreen === 'settings' && this.settings.key(e)) return;
      this.pause.key(e);
      return;
    }
    if (this.map.visible) {
      if (e.code === 'Escape' || matches(this.ctx.input.bindings, 'map', e.code)) this.closeModal();
      else this.map.key(e);
      return;
    }
    // Esc закрывает окно, а без окон открывает паузу; preventDefault не вызываем
    if (e.code === 'Escape') {
      if (this.modalOpen) this.closeModal();
      else this.openModal('pause');
      return;
    }
    const b = this.ctx.input.bindings;
    if (matches(b, 'map', e.code) && !this.modalOpen) {
      this.openModal('map');
      return;
    }
    const n = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code);
    if (this.perks.visible || this.dialog.visible) {
      if (n >= 0) (this.perks.visible ? this.perks : this.dialog).pick(n);
      return;
    }
    if (this.trade.visible) return;
    if (matches(b, 'journal', e.code)) {
      if (this.journal.visible) this.closeModal();
      else if (!this.modalOpen) this.openModal('journal');
      return;
    }
    if (this.journal.visible) return;
    if (this.inventory.visible && this.modal === this.inventory && this.inventory.key(e)) {
      // Стрелки и пробел не должны прокручивать страницу
      if (e.code !== 'Escape') e.preventDefault();
      return;
    }
    if (matches(b, 'inventory', e.code)) {
      if (this.inventory.visible) this.closeModal();
      else this.openModal('inventory');
    } else if (matches(b, 'perks', e.code) && !this.inventory.visible) this.openModal('perk');
  }

  private onTopBar(a: TopBarAction): void {
    if (a === 'quick') this.game2.quickHeal();
    else this.openModal(a);
  }

  /** Открыть окно: мир на паузе, ввод сброшен. */
  private openModal(which: 'inventory' | 'perk' | 'journal' | 'pause' | 'map'): void {
    if (this.death.visible || this.game2.isPlayerDead) return;
    // Из паузы можно перейти в карту или журнал: меню паузы прячется
    this.pause.setVisible(false);
    this.map.setVisible(false);
    if (which === 'pause' || which === 'map') {
      this.closeModal();
      if (which === 'pause') this.showPause();
      else this.map.open(this.game2.mapWorld());
    } else if (which === 'journal') {
      this.inventory.setVisible(false);
      this.perks.setVisible(false);
      this.journal.open();
    } else if (which === 'perk') {
      const offer = this.game2.perkOffer();
      if (offer.length === 0) return;
      this.inventory.setVisible(false);
      this.perks.open(offer);
    } else {
      this.perks.setVisible(false);
      this.inventory.open();
    }
    this.pauseForModal();
  }

  /** Мир на паузе, пока открыто окно; ввод сброшен. */
  private pauseForModal(): void {
    this.controls.setVisible(false);
    this.ctx.input.reset();
    if (!this.scene.isPaused('Game')) this.scene.pause('Game');
  }

  /** Разговор с жителем. */
  private openTalk(req: TalkRequest): void {
    const d = GAME_DATA.dialogues.get(req.dialogueId);
    if (!d || this.death.visible) return;
    this.closeModal();
    this.talkReq = req;
    if (req.custom) this.showCustom(req.custom);
    else {
      this.talkSession = new DialogSession(d, (n) => this.game2.randInt(n), req.start);
      this.showDialog(this.talkSession.view());
    }
    this.pauseForModal();
  }

  private showDialog(v: DialogView): void {
    const req = this.talkReq;
    if (!req) return;
    this.custom = null;
    this.dialog.show(
      t(`npc.${req.npcId}`),
      t(v.text, { village: req.village, name: this.ctx.heroName }),
      v.options.map((o) => t(o)),
    );
  }

  private showCustom(c: CustomTalk): void {
    this.custom = c;
    this.talkSession = null;
    this.dialog.show(
      t(c.speaker),
      t(c.text, { name: this.ctx.heroName, ...c.params }),
      c.options.map((o) => t(o.text)),
    );
  }

  private onDialogChoose(i: number): void {
    const req = this.talkReq;
    if (this.custom && req) {
      const opt = this.custom.options[i];
      if (!opt) return;
      const next = this.game2.questChoose(opt.id, req);
      if (next) this.showCustom(next);
      else this.closeModal();
      return;
    }
    const step = this.talkSession?.choose(i);
    if (!step || !req) return;
    if (step.kind === 'node') {
      this.showDialog(step.view);
      return;
    }
    if (step.action === 'trade' && req.site) {
      this.dialog.setVisible(false);
      this.trade.open(this.game2.tradeStock(req.site, req.npcId));
      return;
    }
    if (step.action === 'quest') {
      const next = this.game2.questAction(req);
      if (next) {
        this.showCustom(next);
        return;
      }
    }
    if (step.action === 'rest' && req.site) this.game2.innRest(req.site);
    this.closeModal();
  }

  private closeModal(): void {
    if (!this.modalOpen) return;
    this.inventory.setVisible(false);
    this.perks.setVisible(false);
    this.dialog.setVisible(false);
    this.trade.setVisible(false);
    this.journal.setVisible(false);
    this.pause.setVisible(false);
    // Метки могли поменяться на карте
    if (this.map.visible) this.minimap.redraw(this.game2.world.playerTile.x, this.game2.world.playerTile.y);
    this.map.setVisible(false);
    this.talkSession = null;
    this.custom = null;
    this.ctx.input.reset();
    if (this.scene.isPaused('Game')) this.scene.resume('Game');
    this.controls.setVisible(this.ctx.input.scheme === 'touch' && !this.death.visible);
  }

  private showPause(): void {
    this.pauseScreen = 'pause';
    const rows: MenuRow[] = [
      { kind: 'button', id: 'resume', text: t('menu.resume'), primary: true },
      { kind: 'button', id: 'map', text: t('menu.map') },
      { kind: 'button', id: 'journal', text: t('journal.title') },
      { kind: 'button', id: 'settings', text: t('menu.settings') },
    ];
    this.pause.open(t('menu.pause'), rows);
  }

  private onPauseSelect(id: string): void {
    this.ctx.audio.play('click');
    if (this.pauseScreen === 'settings' && this.settings.select(id)) return;
    if (id === 'resume') this.closeModal();
    else if (id === 'map' || id === 'journal') this.openModal(id);
    else if (id === 'settings') {
      this.pauseScreen = 'settings';
      this.settings.tab = 'sound';
      this.settings.open();
    } else if (id === 'back') this.closeModal();
  }

  private onSettingStep(id: string, dir: -1 | 1): void {
    if (this.pauseScreen === 'settings') this.settings.step(id, dir);
  }

  private onPerkChosen(id: string): void {
    const game = this.game2;
    if (!game.hero.choosePerk(id)) return;
    game.notify('toast.perk', { name: `perk.${id}.name` });
    // Ещё есть невыбранные перки (несколько уровней сразу): следующее предложение
    const next = game.perkOffer();
    if (next.length > 0) this.perks.open(next);
    else this.closeModal();
  }

  override update(_time: number, delta: number): void {
    this.controls.update();
    this.hud.update(delta / 1000);
    this.topBar.update(delta / 1000);
    this.map.update(delta / 1000);
    // Небо стоит на месте, пока мир на паузе
    if (!this.scene.isPaused('Game'))
      this.sky.update(delta / 1000, this.scale.width, this.scale.height, this.unit, this.game2.sky());
    this.updateQuestUi(delta);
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
            `${t('debug.mobs')}: ${game.debugInfo().mobs}  ${t('debug.god')}: ${game.debugInfo().god ? '+' : '-'}\n` +
            `${t('debug.time')}: ${Math.floor(game.hour)}:${String(Math.floor((game.hour % 1) * 60)).padStart(2, '0')}  ${t(`weather.${game.sky().weather}`)}  ${t('debug.save')}: ${Math.round(this.ctx.saves.lastSize / 1024)} KB`,
        );
      }
    }
  }
}
