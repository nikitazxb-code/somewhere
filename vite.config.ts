import playgamaBridge from '@playgama/bridge/vite';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** SDK YouTube Playables: по документации YouTube грузится с их адреса раньше кода игры. */
const YT_SDK_URL = 'https://www.youtube.com/game_api/v1';

/** Тег SDK YouTube первым в <head>. */
function youtubeSdk(): Plugin {
  return {
    name: 'youtube-playables-sdk',
    transformIndexHtml: () => [{ tag: 'script', attrs: { src: YT_SDK_URL }, injectTo: 'head-prepend' }],
  };
}

/** Конфиг Bridge: интервал межстраничной рекламы не чаще раза в 2 минуты. */
const BRIDGE_CONFIG = { advertisement: { minimumDelayBetweenInterstitial: 120 } };

/** Конфиг Bridge рядом с index.html. */
function bridgeConfig(): Plugin {
  return {
    name: 'playgama-bridge-config',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'playgama-bridge-config.json',
        source: `${JSON.stringify(BRIDGE_CONFIG, null, 2)}\n`,
      });
    },
  };
}

// Режим сборки = площадка: vite build --mode playgama | youtube (без режима — LocalPlatform)
export default defineConfig(({ mode }) => ({
  base: './',
  plugins:
    mode === 'playgama'
      ? [playgamaBridge({ mode: 'local' }), bridgeConfig()]
      : mode === 'youtube'
        ? [youtubeSdk()]
        : [],
  build: {
    target: 'es2020',
    outDir: 'dist',
    emptyOutDir: true,
    assetsDir: 'assets',
    sourcemap: false,
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        // Отдельные чанки: код игры и Phaser
        manualChunks(id: string) {
          if (id.includes('node_modules/phaser')) return 'phaser';
          return undefined;
        },
        entryFileNames: 'assets/[name]-[hash].js',
        chunkFileNames: 'assets/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
}));
