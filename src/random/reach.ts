import type { Grid } from './grid.js';

export interface Reach {
  /** The cells that were reached, in the order they were: each after the one it was reached from. */
  readonly order: readonly number[];
  /** By cell: the one beside it that it was reached from; -1 for a start and for one never reached. */
  readonly before: Int32Array;
  /** By cell: the start it was reached from in the end, itself for one of those; -1 for one never reached. */
  readonly startOf: Int32Array;
  /** By cell: how far it is; infinite for one never reached. */
  readonly far: Float64Array;
}

/**
 * Goes out from `starts` over the grid, always on to the nearest cell not reached yet. `farOf` says how far `next` is when it is reached from
 * `cell`, itself `far`; infinite where there is no way.
 */
export function reach({ count, neighbours }: Grid, starts: readonly number[], farOf: (far: number, next: number, cell: number) => number, startAt: (start: number) => number = () => 0): Reach {
  const far = new Float64Array(count).fill(Infinity);
  const before = new Int32Array(count).fill(-1);
  const startOf = new Int32Array(count).fill(-1);
  const isDone = new Uint8Array(count);
  const order: number[] = [];
  const open = new Queue();
  for (const start of starts) open.add(start, far[start] = startAt(start));
  for (let cell = open.next(); cell !== null; cell = open.next()) {
    if (isDone[cell]) continue;
    isDone[cell] = 1;
    order.push(cell);
    startOf[cell] = before[cell] < 0 ? cell : startOf[before[cell]];
    for (const next of neighbours[cell]) {
      if (isDone[next]) continue;
      const at = farOf(far[cell], next, cell);
      if (at >= far[next]) continue;
      far[next] = at;
      before[next] = cell;
      open.add(next, at);
    }
  }
  return { order, before, startOf, far };
}

/** The cells from `cell` back to the start it was reached from, both in it. */
export function wayBack({ before }: Reach, cell: number): number[] {
  const way = [cell];
  for (let at = before[cell]; at >= 0; at = before[at]) way.push(at);
  return way;
}

/** Gives back what is added to it from the least on, of two alike the lower cell: a binary heap. */
export class Queue {
  private readonly cells: number[] = [];
  private readonly values: number[] = [];

  add(cell: number, value: number): void {
    let at = this.cells.length;
    for (; at > 0; at = (at - 1) >> 1) {
      const above = (at - 1) >> 1;
      if (!this.isBefore(cell, value, above)) break;
      this.put(at, this.cells[above], this.values[above]);
    }
    this.put(at, cell, value);
  }

  /** What {@link next} gives back, with its value. */
  first(): { readonly cell: number; readonly value: number } | null {
    return this.cells.length > 0 ? { cell: this.cells[0], value: this.values[0] } : null;
  }

  next(): number | null {
    const [first] = this.cells;
    const cell = this.cells.pop();
    const value = this.values.pop();
    if (cell === undefined || value === undefined) return null;
    const { length } = this.cells;
    if (length === 0) return first;
    let at = 0;
    for (let below = 1; below < length; below = at * 2 + 1) {
      if (below + 1 < length && this.isBefore(this.cells[below + 1], this.values[below + 1], below)) below++;
      if (this.isBefore(cell, value, below)) break;
      this.put(at, this.cells[below], this.values[below]);
      at = below;
    }
    this.put(at, cell, value);
    return first;
  }

  private isBefore(cell: number, value: number, at: number): boolean {
    return value < this.values[at] || (value === this.values[at] && cell < this.cells[at]);
  }

  private put(at: number, cell: number, value: number): void {
    this.cells[at] = cell;
    this.values[at] = value;
  }
}
