import Phaser from 'phaser';
import { TEX } from '../art/textures';
import { TILE } from '../art/tiles';
import type { Interactable } from './interact';
import type { WorldChanges } from './WorldChanges';

export interface ChestSpot {
  id: string;
  table: string;
  /** Тайл. */
  x: number;
  y: number;
  /** dig — зарытый клад (крестик на земле), иначе сундук. */
  look?: 'dig';
}

interface Chest extends ChestSpot {
  sprite: Phaser.GameObjects.Image;
}

/** Сундуки: спрайты, открытие один раз за игру (список открытых в WorldChanges). */
export class Chests {
  private list: Chest[] = [];

  constructor(
    private scene: Phaser.Scene,
    private changes: WorldChanges,
    /** Выпала добыча: таблица и точка в пикселях. */
    private onOpen: (table: string, x: number, y: number) => void,
  ) {}

  add(spot: ChestSpot): void {
    if (this.list.some((c) => c.id === spot.id)) return;
    const px = (spot.x + 0.5) * TILE;
    const py = (spot.y + 1) * TILE;
    const sprite = this.scene.add
      .image(
        px,
        py,
        spot.look === 'dig' ? TEX.dig : TEX.chest,
        this.changes.openedChests.has(spot.id) ? 1 : 0,
      )
      .setOrigin(0.5, 1)
      .setDepth(py);
    this.list.push({ ...spot, sprite });
  }

  /** Убрать сундуки, для которых filter вернул true (все — без аргумента). */
  remove(filter: (c: ChestSpot) => boolean = () => true): void {
    this.list = this.list.filter((c) => {
      if (!filter(c)) return true;
      c.sprite.destroy();
      return false;
    });
  }

  interactables(): Interactable[] {
    return this.list
      .filter((c) => !this.changes.openedChests.has(c.id))
      .map((c) => ({
        x: c.sprite.x,
        y: c.sprite.y,
        reach: 22,
        hint: c.look === 'dig' ? 'hint.dig' : 'hint.chest',
        act: () => this.open(c),
      }));
  }

  private open(c: Chest): void {
    if (this.changes.openedChests.has(c.id)) return;
    this.changes.openedChests.add(c.id);
    c.sprite.setFrame(1);
    this.onOpen(c.table, c.sprite.x, c.sprite.y - 4);
  }
}
