# Проснуться в Эльдории

2D top-down бродилка в средневековом фэнтези для HTML5-порталов (Playgama Bridge, YouTube Playables и др.).
TypeScript + Vite + Phaser 3 (Arcade Physics). Вся графика рисуется кодом, внешних ассетов нет.

Полное ТЗ: [TZ.md](TZ.md). Правила разработки: [CLAUDE.md](CLAUDE.md).

## Статус

| Этап | Что готово |
|---|---|
| 1. Каркас | Vite, TS strict, Phaser, `PlatformService` + `LocalPlatform`, адаптивный экран с учётом DPR, процедурные спрайты, ходьба (клавиатура, мышь, touch) |

Сейчас мир — временная тестовая поляна 64×64 (`src/world/testField.ts`). На этапе 2 её заменит генерация чанками.

## Запуск

```bash
npm install
npm run dev            # dev-сервер, http://localhost:5173
npm run build          # прод-сборка в dist/
npm run check:bundle   # проверка лимитов бандла (после build)
npm run test           # Vitest
npm run lint
npm run typecheck
```

Параметры адреса (только dev-сборка):
- `?debug=1` — оверлей FPS, тайл героя, схема ввода; клавиша T телепортирует героя к курсору; `window.__eldoria` даёт доступ к игре и платформе (например `__eldoria.platform.simulatePause()`).
- `?seed=текст` — seed поляны.

В релизной сборке отладка выключена (`import.meta.env.DEV`).

## Управление

Схема переключается автоматически по последнему вводу.

| Действие | Клавиатура | Мышь | Touch |
|---|---|---|---|
| Идти | WASD / стрелки | ЛКМ: идти к точке (зажать — следовать за курсором) | Стик слева (появляется под пальцем) |
| Удар | Пробел | — | Большая кнопка справа (удержание — серия) |
| Уворот | Shift | ПКМ (в сторону курсора) | Кнопка «»» |
| Действие | E | — | Кнопка с ладонью |

Esc не перехватывается. Окна и пауза появятся на следующих этапах.

## Структура

```
src/
  main.ts              # вход: платформа, язык, Phaser, ресайз, пауза по событиям платформы
  platform/            # PlatformService, BasePlatform, LocalPlatform, createPlatform
  scenes/              # Boot (генерация текстур), Game (мир, герой, камера), UI (HUD и touch)
  systems/             # I18n, display (DPR и зум), context, debug
  world/               # rng (сидируемый PRNG), testField (временная поляна)
  entities/            # Player
  input/               # InputHub (общее состояние ввода), moveVector (чистая математика)
  art/                 # palette, PixelCanvas, hero, tiles, effects, icons, textures
  ui/                  # TouchControls, safeArea
data/i18n/             # ru.json, en.json
tests/                 # Vitest
scripts/check-bundle.mjs
store/                 # материалы для порталов (не входят в бандл)
```

### Экран и чёткость пикселей

- Буфер canvas в реальных пикселях устройства (`innerWidth × devicePixelRatio`), CSS-размер равен окну.
- Мир масштабируется целым зумом (`worldZoom`: около 12 тайлов по короткой стороне, не меньше 9).
- Камера центрируется на герое с привязкой к реальному пикселю, поэтому пиксели не «плывут».
- Интерфейс (`UIScene`) рисуется в реальных пикселях с зумом 1, размеры заданы в CSS-пикселях × DPR, поэтому текст чёткий.
- Ресайз и поворот меняют только размер буфера, состояние игры сохраняется.

### Платформа

Весь код общается с площадкой только через `PlatformService` (`src/platform/`). Сейчас подключён `LocalPlatform`
(IndexedDB, а без него память; реклама имитируется паузой). Bridge и YouTube SDK подключаются на этапе 8.
`save()` до завершения `load()` запрещён на уровне `BasePlatform`.

## Как добавить моба или предмет

Данные появятся на этапах 3–4 (`data/mobs.json`, `data/items.json`). Раздел будет дополнен.

## ZIP-сборка

`npm run build:zip` появится на этапе 9.
