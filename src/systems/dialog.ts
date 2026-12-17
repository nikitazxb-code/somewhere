import type { DialogAction, Dialogue, DialogNode } from '../data/types';

/** Шаг разговора: текст реплики (ключ i18n) и подписи вариантов. */
export interface DialogView {
  text: string;
  options: string[];
}

export type DialogStep = { kind: 'node'; view: DialogView } | { kind: 'action'; action: DialogAction };

/** Разговор по дереву диалога. pick выбирает одну из реплик узла. */
export class DialogSession {
  private node: DialogNode;

  constructor(
    readonly dialogue: Dialogue,
    private pick: (n: number) => number,
    start?: string,
  ) {
    this.node = this.nodeOf(start && dialogue.nodes[start] ? start : dialogue.start);
  }

  private nodeOf(id: string): DialogNode {
    const n = this.dialogue.nodes[id];
    if (!n) throw new Error(`Диалог ${this.dialogue.id}: нет узла ${id}`);
    return n;
  }

  view(): DialogView {
    const i = Math.min(this.node.text.length - 1, Math.max(0, this.pick(this.node.text.length)));
    return { text: this.node.text[i] ?? '', options: this.node.options.map((o) => o.text) };
  }

  /** Выбор варианта: переход к узлу или действие (торговля, отдых, выход). */
  choose(i: number): DialogStep | null {
    const o = this.node.options[i];
    if (!o) return null;
    if (o.next) {
      this.node = this.nodeOf(o.next);
      return { kind: 'node', view: this.view() };
    }
    return o.action ? { kind: 'action', action: o.action } : null;
  }
}
