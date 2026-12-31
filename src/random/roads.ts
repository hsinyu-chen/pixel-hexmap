import type { Grid } from './grid.js';
import { reach, wayBack } from './reach.js';

/** What a step into a cell costs a road: over plain land from 1 to 2, up to the highest mountains `climb` more. */
const COST = { climb: 16, rough: 1, shore: 1.5, bridge: 4, alongRiver: 40, alongWall: 40 } as const;

/** What a road goes over. */
export interface RoadLand {
  /** Whether a road can go through a cell. */
  readonly isOpen: (cell: number) => boolean;
  readonly isRiver: (cell: number) => boolean;
  readonly isShore: (cell: number) => boolean;
  /** Whether a wall is to stand there: a road goes through it in one cell. */
  readonly isWall: (cell: number) => boolean;
  /** From 0 to 1. */
  readonly heightOf: (cell: number) => number;
  /** How rough it is besides, from 0 to 1: roads bend around it. */
  readonly roughOf: (cell: number) => number;
}

/** What a step into a cell costs, and how much more that is into a river and along a wall. */
function costsOver({ isRiver, isShore, isWall, heightOf, roughOf }: RoadLand) {
  return {
    costOf: (cell: number) => {
      const steep = heightOf(cell) * heightOf(cell);
      return 1 + COST.rough * roughOf(cell) + COST.climb * steep * steep + (isShore(cell) ? COST.shore : 0);
    },
    wetCost: (from: number, to: number) => (!isRiver(to) ? 0 : isRiver(from) ? COST.alongRiver : COST.bridge),
    wallCost: (from: number, to: number) => (isWall(from) && isWall(to) ? COST.alongWall : 0),
  };
}

/** The cheapest road from a cell to one that `isEnd` holds for, both in it, over no river; null where it would cost more than `most`. */
export function roadTo(grid: Grid, from: number, isEnd: (cell: number) => boolean, land: RoadLand, most: number): number[] | null {
  const { costOf, wallCost } = costsOver(land);
  let isThere = false;
  const net = reach(grid, [from], (far, next, cell) => {
    // No cell after the first end is nearer.
    isThere ||= isEnd(cell);
    const at = !isThere && land.isOpen(next) && !land.isRiver(next) ? far + costOf(next) + wallCost(cell, next) : Infinity;
    return at > most ? Infinity : at;
  });
  const end = net.order.find(isEnd);
  return end === undefined ? null : wayBack(net, end).reverse();
}

/** The cheapest roads that join all of `towns` that land joins, each from one town to another, both in it. They are looked for from every town at once. Those of `towns` that are in one of the roads `before` are joined already. */
export function roadsOf(grid: Grid, towns: readonly number[], land: RoadLand, before: readonly (readonly number[])[] = []): number[][] {
  const { isOpen, isRiver } = land;
  const { costOf, wetCost, wallCost } = costsOver(land);
  const net = reach(grid, towns, (far, next, cell) => (isOpen(next) ? far + costOf(next) + wetCost(cell, next) + wallCost(cell, next) : Infinity));

  const townOf = net.startOf;
  const links = net.order.flatMap(one => grid.neighbours[one]
    .filter(other => other > one && townOf[other] >= 0 && townOf[other] !== townOf[one])
    .map(other => ({ one, other, cost: net.far[one] + net.far[other] + (isRiver(one) ? wetCost(one, other) : 0) + wallCost(one, other) })));
  links.sort((a, b) => a.cost - b.cost || a.one - b.one || a.other - b.other);

  const roads: number[][] = [];
  const groups = new Map(towns.map(town => [town, town]));
  /** Whether two towns were not joined yet. */
  const join = (one: number, other: number): boolean => {
    const [group, joined] = [groups.get(one)!, groups.get(other)!];
    if (group === joined) return false;
    for (const [town, of] of groups) if (of === joined) groups.set(town, group);
    return true;
  };
  for (const road of before) {
    const on = road.filter(cell => groups.has(cell));
    for (const cell of on.slice(1)) join(on[0], cell);
  }
  for (const { one, other } of links) {
    if (!join(townOf[one], townOf[other])) continue;
    roads.push([...wayBack(net, one).reverse(), ...wayBack(net, other)]);
  }
  return roads;
}
