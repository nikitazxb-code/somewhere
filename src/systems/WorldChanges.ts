/**
 * Изменения мира относительно seed: открытые сундуки, побеждённые хранители, посещённые деревни.
 * Сам мир не хранится; этот объект сериализуется в сохранение на этапе 7.
 */
export class WorldChanges {
  readonly openedChests = new Set<string>();
  readonly defeatedBosses = new Set<string>();
  readonly visitedVillages = new Set<number>();
}
