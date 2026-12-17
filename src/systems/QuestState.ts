// Состояние сюжета и поручений. Без Phaser: сериализуется в сохранение на этапе 7.
import type { QuestDef, ShardId } from '../data/types';
import { SHARDS } from '../data/types';
import { Emitter } from '../platform/Emitter';

/** Этапы основного сюжета по порядку. */
export const MAIN_STAGES = ['meet_mentor', 'find_village', 'shards', 'monolith', 'shatter', 'done'] as const;
export type MainStage = (typeof MAIN_STAGES)[number];

export type SideStatus = 'active' | 'ready' | 'done';

export interface SideQuest {
  /** Ключ: деревня-заказчик. */
  key: string;
  def: QuestDef;
  village: number;
  /** Площадка-цель (лагерь, руины, деревня получателя) или null. */
  target: number | null;
  progress: number;
  status: SideStatus;
}

export class QuestState {
  main: MainStage = 'meet_mentor';
  readonly shards = new Set<ShardId>();
  readonly side = new Map<string, SideQuest>();
  /** Отслеживаемое поручение: 'main' или ключ побочного. */
  tracked = 'main';
  readonly changed = new Emitter<void>();

  /** Перейти к этапу, только вперёд. */
  advance(to: MainStage): boolean {
    if (MAIN_STAGES.indexOf(to) <= MAIN_STAGES.indexOf(this.main)) return false;
    this.main = to;
    this.changed.emit();
    return true;
  }

  /** Осколок получен; три — путь к Монолиту. */
  addShard(id: ShardId): void {
    if (this.shards.has(id)) return;
    this.shards.add(id);
    if (SHARDS.every((s) => this.shards.has(s))) this.advance('monolith');
    this.changed.emit();
  }

  accept(q: Omit<SideQuest, 'progress' | 'status'>): SideQuest {
    const sq: SideQuest = { ...q, progress: 0, status: 'active' };
    this.side.set(q.key, sq);
    this.tracked = q.key;
    this.changed.emit();
    return sq;
  }

  private bump(q: SideQuest, n = 1): void {
    q.progress = Math.min(q.def.count, q.progress + n);
    if (q.progress >= q.def.count) q.status = 'ready';
    this.changed.emit();
  }

  /** Побеждён моб: охота и зачистка лагеря. tag — метка площадки охраны. */
  onKill(mobId: string, tag: string | null): void {
    for (const q of this.side.values()) {
      if (q.status !== 'active') continue;
      if (q.def.type === 'kill' && q.def.mobs?.includes(mobId)) this.bump(q);
      if (q.def.type === 'clear' && tag === `site:${q.target}`) this.bump(q);
    }
  }

  /** Найден потерявшийся (find) — пора домой к заказчику. */
  markReady(key: string): void {
    const q = this.side.get(key);
    if (!q || q.status !== 'active') return;
    q.progress = q.def.count;
    q.status = 'ready';
    this.changed.emit();
  }

  complete(key: string): void {
    const q = this.side.get(key);
    if (!q) return;
    q.status = 'done';
    if (this.tracked === key) this.tracked = 'main';
    this.changed.emit();
  }

  /** Активные и готовые поручения (для журнала). */
  open(): SideQuest[] {
    return [...this.side.values()].filter((q) => q.status !== 'done');
  }
}
