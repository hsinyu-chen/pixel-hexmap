import type { Grid } from './grid.js';
import { reach, wayBack } from './reach.js';

/** What a step into a cell costs a road: over plain land from 1 to 2, up to the highest mountains `climb` more. */
const COST = { climb: 16, rough: 1, shore: 1.5, bridge: 4, alongRiver: 40 } as const;

/** What a road goes over. */
export interface RoadLand {
  /** Whether a road can go through a cell. */
  readonly isOpen: (cell: number) => boolean;
  readonly isRiver: (cell: number) => boolean;
  readonly isShore: (cell: number) => boolean;
  /** From 0 to 1. */
  readonly heightOf: (cell: number) => number;
  /** How rough it is besides, from 0 to 1: roads bend around it. */
  readonly roughOf: (cell: number) => number;
}

/** The cheapest roads that join all of `towns` that land joins, each from one town to another, both in it. They are looked for from every town at once. */
export function roadsOf(grid: Grid, towns: readonly number[], { isOpen, isRiver, isShore, heightOf, roughOf }: RoadLand): number[][] {
  const costOf = (cell: number) => {
    const steep = heightOf(cell) * heightOf(cell);
    return 1 + COST.rough * roughOf(cell) + COST.climb * steep * steep + (isShore(cell) ? COST.shore : 0);
  };
  const wetCost = (from: number, to: number) => (!isRiver(to) ? 0 : isRiver(from) ? COST.alongRiver : COST.bridge);
  const net = reach(grid, towns, (far, next, cell) => (isOpen(next) ? far + costOf(next) + wetCost(cell, next) : Infinity));

  const townOf = net.startOf;
  const links = net.order.flatMap(one => grid.neighbours[one]
    .filter(other => other > one && townOf[other] >= 0 && townOf[other] !== townOf[one])
    .map(other => ({ one, other, cost: net.far[one] + net.far[other] + (isRiver(one) ? wetCost(one, other) : 0) })));
  links.sort((a, b) => a.cost - b.cost || a.one - b.one || a.other - b.other);

  const roads: number[][] = [];
  const groups = new Map(towns.map(town => [town, town]));
  for (const { one, other } of links) {
    const [group, joined] = [groups.get(townOf[one])!, groups.get(townOf[other])!];
    if (group === joined) continue;
    for (const [town, of] of groups) if (of === joined) groups.set(town, group);
    roads.push([...wayBack(net, one).reverse(), ...wayBack(net, other)]);
  }
  return roads;
}
