import { cellsWhere, type Grid } from './grid.js';

/** What there is around some cells to shut them in with. */
export interface Fence {
  /** How much it takes to shut a cell; 0 for one that is shut. */
  readonly costOf: (cell: number) => number;
  /** Whether a cell is outside. */
  readonly isOut: (cell: number) => boolean;
}

/**
 * All that is shut in with `start` once as little as possible is shut around it: what is behind the shut cells, and those that had to be shut for it, but not those that were. Of two ways that take as much it is the
 * one closer in. What is outside right beside `start` stays there.
 */
export function enclosed(grid: Grid, start: readonly number[], { costOf, isOut }: Fence): ReadonlySet<number> {
  const { count, neighbours } = grid;
  // What goes from the start to the outside, as much through each cell as it takes to shut it, can be no more than the least that shuts all ways: where it is as much, that is full.
  const isStart = new Uint8Array(count);
  for (const cell of start) isStart[cell] = 1;
  const room = Float64Array.from({ length: count }, (_, cell) => (isStart[cell] ? Infinity : costOf(cell)));
  const out = new Uint8Array(count);
  for (let cell = 0; cell < count; cell++) if (!isStart[cell] && room[cell] > 0 && isOut(cell)) out[cell] = 1;
  const isWay = (from: number, to: number) => room[to] > 0 && !(isStart[from] === 1 && out[to] === 1);
  /** By a cell and the place of another among those beside it: how much goes from there to that. */
  const sent = new Float64Array(count * 6);
  const sentTo = (from: number, to: number) => from * 6 + neighbours[from].indexOf(to);
  const through = new Float64Array(count);

  // Each cell has two ends, `cell * 2` where something comes in and one more where it goes out. From an end one can go to those of the cells beside it, and last to the other one of its own cell.
  const toOf = (end: number, way: number) => {
    const cell = end >> 1;
    return way === neighbours[cell].length ? end ^ 1 : neighbours[cell][way] * 2 + (end % 2 ? 0 : 1);
  };
  /** How much more can go from an end to the next one, or back where something came from there. */
  const left = (end: number, to: number) => {
    const [from, cell] = [end >> 1, to >> 1];
    if (from === cell) return end % 2 ? through[cell] : room[cell] - through[cell];
    return end % 2 ? (isWay(from, cell) ? Infinity : 0) : sent[sentTo(cell, from)];
  };
  const send = (end: number, to: number, much: number) => {
    const [from, cell] = [end >> 1, to >> 1];
    if (from === cell) through[cell] += end % 2 ? -much : much;
    else if (end % 2) sent[sentTo(from, cell)] += much;
    else sent[sentTo(cell, from)] -= much;
  };
  const isLast = (end: number) => end % 2 === 0 && out[end >> 1] === 1;

  for (;;) {
    /** How many ends it is from the start to each one, as far as the first that is outside. */
    const steps = new Int32Array(count * 2).fill(-1);
    const ends = start.map(cell => cell * 2 + 1);
    for (const end of ends) steps[end - 1] = steps[end] = 0;
    let isOver = true;
    for (const end of ends) {
      if (isLast(end)) {
        isOver = false;
        break;
      }
      for (let way = 0; way <= neighbours[end >> 1].length; way++) {
        const to = toOf(end, way);
        if (steps[to] >= 0 || left(end, to) === 0) continue;
        steps[to] = steps[end] + 1;
        ends.push(to);
      }
    }
    if (isOver) return new Set(cellsWhere(grid, cell => steps[cell * 2] >= 0));
    // Sends all that can go out by ways as short as that, each end trying its own one after the other.
    const tried = new Uint8Array(count * 2);
    for (const cell of start) {
      const path = [cell * 2 + 1];
      while (path.length > 0) {
        const end = path[path.length - 1];
        if (isLast(end)) {
          const least = path.slice(1).reduce((most, to, i) => Math.min(most, left(path[i], to)), Infinity);
          path.slice(1).forEach((to, i) => send(path[i], to, least));
          path.length = 1;
          continue;
        }
        if (tried[end] > neighbours[end >> 1].length) {
          path.pop();
          if (path.length > 0) tried[path[path.length - 1]]++;
          continue;
        }
        const to = toOf(end, tried[end]);
        if (steps[to] === steps[end] + 1 && left(end, to) > 0) path.push(to);
        else tried[end]++;
      }
    }
  }
}
