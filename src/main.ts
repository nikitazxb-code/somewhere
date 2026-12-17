import Phaser from 'phaser';
import { css } from './art/palette';
import { detectInitialScheme, InputHub } from './input/InputHub';
import { createPlatform } from './platform/createPlatform';
import { BootScene } from './scenes/BootScene';
import { EndingScene } from './scenes/EndingScene';
import { GameScene } from './scenes/GameScene';
import { PrologueScene } from './scenes/PrologueScene';
import { UIScene } from './scenes/UIScene';
import { setContext, type GameContext } from './systems/context';
import { DEBUG } from './systems/debug';
import { canvasSize, getDpr } from './systems/display';
import { MenuScene } from './scenes/MenuScene';
import { SaveManager } from './systems/SaveManager';
import { AudioEngine } from './audio/AudioEngine';
import { applySettings } from './systems/settings';
import { parseSeed } from './world/rng';
import { setLoading } from './ui/splash';

/** Запрещаем жесты браузера на игровом поле: масштаб, прокрутку, меню. */
function blockBrowserGestures(): void {
  const stop = (e: Event) => e.preventDefault();
  document.addEventListener('contextmenu', stop);
  document.addEventListener('gesturestart', stop);
  document.addEventListener('dblclick', stop);
  document.addEventListener('touchmove', stop, { passive: false });
  document.addEventListener('selectstart', stop);
}

async function boot(): Promise<void> {
  blockBrowserGestures();
  setLoading(0.35);
  const platform = createPlatform();
  await platform.init();
  setLoading(0.5);
  // Заставка из index.html уже на экране
  requestAnimationFrame(() => platform.firstFrameReady());
  // Сохранение читаем до любой записи и до меню («Продолжить»)
  const saves = new SaveManager(platform);
  await saves.load();
  setLoading(0.65);

  // Seed задаёт меню; параметр ?seed= — для отладки
  const seedText = new URLSearchParams(location.search).get('seed') ?? 'somewhere';
  const ctx: GameContext = {
    platform,
    input: new InputHub(detectInitialScheme()),
    dpr: getDpr(),
    uiScale: 1,
    seed: parseSeed(seedText),
    seedText,
    heroName: '',
    saves,
    audio: new AudioEngine(platform),
    resume: null,
  };
  applySettings(ctx);

  const size = canvasSize(window.innerWidth, window.innerHeight, ctx.dpr);
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: css('bg'),
    width: size.width,
    height: size.height,
    pixelArt: true,
    roundPixels: true,
    banner: false,
    disableContextMenu: true,
    // Звук синтезируем сами через Web Audio (этап 7)
    audio: { noAudio: true },
    input: { activePointers: 3 },
    scale: { mode: Phaser.Scale.NONE, zoom: 1 / ctx.dpr },
    physics: { default: 'arcade', arcade: { debug: false } },
    scene: [BootScene, MenuScene, PrologueScene, GameScene, UIScene, EndingScene],
  });
  setContext(game, ctx);
  setLoading(0.75);

  // Пауза только по событиям площадки
  platform.onPause(() => {
    ctx.input.reset();
    game.loop.sleep();
    ctx.audio.pause();
    // При паузе площадки — сохранить прогресс
    void saves.flush();
  });
  platform.onResume(() => {
    game.loop.wake();
    ctx.audio.resume();
  });
  // Звук стартует только после первого касания или клавиши игрока
  const unlock = () => ctx.audio.unlock();
  for (const ev of ['pointerdown', 'keydown', 'touchend'])
    document.addEventListener(ev, unlock, { capture: true, passive: true });

  // Ресайз и поворот: меняем буфер canvas, состояние игры сохраняется
  let pending = false;
  const onResize = () => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      ctx.dpr = getDpr();
      const s = canvasSize(window.innerWidth, window.innerHeight, ctx.dpr);
      // Порядок важен: setZoom после resize обновляет CSS-размер canvas и границы ввода
      game.scale.resize(s.width, s.height);
      game.scale.setZoom(1 / ctx.dpr);
    });
  };
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onResize);
  window.visualViewport?.addEventListener('resize', onResize);
  window.addEventListener('blur', () => ctx.input.reset());

  if (DEBUG) {
    (window as unknown as Record<string, unknown>).__somewhere = { game, platform, ctx };
  }
}

void boot();
