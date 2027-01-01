import { farFrom, type MapPoint } from '../hex-layout.js';
import { clamp, recalled } from '../tile-values.js';
import type { Laid } from './closer-cells.js';
import { makeThin, spotOf } from './closer-drawn.js';
import type { CloserJob } from './closer-job.js';
import { amongHouses } from './closer-landmarks.js';
import { SLOT, type Slot } from './closer-looks.js';
import { TAKEN } from './closer-taken.js';
import { cellsWhere, pieceFrom } from './grid.js';
import { reach, wayBack } from './reach.js';

/** The small houses that stand on the land around them, each by itself, and that land. */
const [SMALL, LAND] = [['hamlets', 'crofts', 'hovels'], ['grass', 'farmland', 'forest', 'barren']] as const satisfies readonly (readonly Slot[])[];
/** How many metres it is from the middle of one block to that of the next, and how far off each is at most, as a share of that. */
const [BLOCK, OFF] = [850, 0.3];
/** How far the rows of blocks are apart, as a share of the same. */
const ROW = Math.sqrt(0.75);
/** The wealth from which on lanes are as orderly as they get, and that below which they are as crooked. */
const [ORDERLY, CROOKED] = [0.5, 0.2];
/** The share of the lanes between two blocks that are not there, and that of those which end blind half way where they are crooked. */
const [GAPS, BLIND] = [0.1, 0.35];
/** How far the middle of one is off a straight line at most, as a share of a block, by the same. */
const [BEND, MORE_BEND] = [0.08, 0.17];
/** How many cells of lanes hang together at least. */
const LEAST = 3;
/** How far it counts from one cell to the next for a way from lanes to a street: in a lane, past small houses, and past any others. */
const [IN_LANE, PAST_SMALL, PAST_OTHERS] = [0.2, 1, 3];
/** How far that is at most: there are no lanes where a street is farther. */
const MOST = 15;

/** Puts the lanes into a part where all else is: nothing but houses gives way to them. Where small houses have no land around them, which theirs is taken from, a yard is in place of one. */
export function addLanes(laid: Laid, { lanes = [], towns }: Pick<CloserJob, 'lanes' | 'towns'>): void {
  const { grid, cellAt, cells, own, taken, isDry } = laid;
  for (const cell of lanes.map(cellAt)) {
    if (cell === null || taken[cell] !== TAKEN.houses) continue;
    cells[cell] = own[cell] + SLOT.lane;
    taken[cell] = TAKEN.road;
  }
  if (!towns.some(({ life }) => life)) return;
  const isSmall = (cell: number) => taken[cell] === TAKEN.houses && isOneOf(SMALL, laid, cell);
  const isLand = (cell: number) => isDry(cell) && (taken[cell] === TAKEN.open || isOneOf(LAND, laid, cell));
  const known = new Set<number>();
  for (const start of cellsWhere(grid, isSmall)) {
    if (known.has(start)) continue;
    const houses = pieceFrom(grid, start, isSmall);
    for (const cell of houses) known.add(cell);
    if (![...houses].some(cell => grid.neighbours[cell].some(isLand))) cells[start] = own[start] + SLOT.grass;
  }
}

/**
 * The cells of the lanes among the small houses of a city that goes by what life is like there, where all of it but its landmarks is in place. They go around blocks of houses, which lie around its `middle`, and from all of them there is a way to a street or a square.
 * The cells `kept` stay as they are, and so do the quarters whose look the settings say.
 */
export function lanesIn(laid: Laid, town: number, middle: MapPoint, kept: ReadonlySet<number>, meters: number): readonly number[] {
  const { grid, taken, cellAt, isInPart, builtAt, waterAt, lifeAt, rollAt, quarterKindAt } = laid;
  const { neighbours, centres } = grid;
  const isFree = (cell: number) => taken[cell] === TAKEN.houses && isInPart(cell) && builtAt(cell) === town && !kept.has(cell) && !amongHouses(laid, cell) && quarterKindAt(cell) !== null;
  const isStreet = (cell: number) => waterAt(cell) === null && (taken[cell] === TAKEN.road || isOneOf(['road'], laid, cell));
  const small = new Set(cellsWhere(grid, cell => isOneOf(SMALL, laid, cell) && isFree(cell)));
  if (small.size === 0) return [];
  const isOpen = (cell: number) => small.has(cell) || isOneOf(LAND, laid, cell) && isFree(cell) && neighbours[cell].some(beside => small.has(beside) || neighbours[beside].some(one => small.has(one)));

  const across = BLOCK / meters;
  const cellNear = (at: MapPoint) => cellAt(spotOf(at));
  /** From -1 to 1. */
  const evenly = (cell: number) => rollAt(cell) * 2 - 1;
  const blockAt = recalled(Infinity, (key: string): MapPoint => {
    const [i, j] = key.split(' ').map(Number);
    const at = { x: middle.x + (i + j / 2) * across, y: middle.y + j * ROW * across };
    const cell = cellNear(at);
    return cell === null ? at : { x: at.x + evenly(cell) * OFF * across, y: at.y + evenly(neighbours[cell][0]) * OFF * across };
  });
  /** The point that three blocks have in common, each so many after the one in the column `i` and the row `j`. */
  const cornerOf = (i: number, j: number, offs: readonly (readonly [number, number])[]) => middleOf(offs.map(([right, down]) => blockAt(`${i + right} ${j + down}`)));
  const blocks = new Set([...small].flatMap(cell => {
    const down = (centres[cell].y - middle.y) / across / ROW;
    const right = (centres[cell].x - middle.x) / across - down / 2;
    return [-1, 0].flatMap(south => [-1, 0].map(east => `${Math.round(right) + east} ${Math.round(down) + south}`));
  }));

  const lanes = new Map<number, null>();
  const lay = (from: MapPoint, to: MapPoint) => {
    const half = middleOf([from, to]);
    const cell = cellNear(half);
    const life = cell === null ? null : lifeAt(cell);
    if (cell === null || !life) return;
    const crooked = clamp((ORDERLY - life.wealth) / (ORDERLY - CROOKED), 0, 1);
    const roll = rollAt(cell);
    if (roll < GAPS) return;
    const off = evenly(neighbours[cell][0]) * (BEND + MORE_BEND * crooked) * across / farFrom(from, to);
    const bent = { x: half.x + (to.y - from.y) * off, y: half.y - (to.x - from.x) * off };
    const way = [...pointsOn(from, bent), ...roll < GAPS + BLIND * crooked ? [] : pointsOn(bent, to)].map(cellNear).filter((one, i, all) => one !== null && one !== all[i - 1]) as number[];
    // One comes to a street, but does not go along beside it.
    const isClear = (one: number, i: number) => !neighbours[one].some(isStreet) || way.slice(Math.max(0, i - 1), i + 2).some(isStreet);
    for (const one of way.filter((next, i) => isOpen(next) && isClear(next, i))) lanes.set(one, null);
  };
  for (const key of blocks) {
    const [i, j] = key.split(' ').map(Number);
    const from = cornerOf(i, j, [[1, 0], [1, 1], [0, 1]]);
    for (const offs of [[[0, 0], [1, 0], [0, 1]], [[1, 0], [2, 0], [1, 1]], [[0, 1], [1, 1], [0, 2]]] as const) lay(from, cornerOf(i, j, offs));
  }

  const toStreet = reach(grid, cellsWhere(grid, cell => isInPart(cell) && isStreet(cell)), (so, next) => (
    lanes.has(next) ? so + IN_LANE : isFree(next) ? so + (isOpen(next) ? PAST_SMALL : PAST_OTHERS) : Infinity));
  const known = new Set<number>();
  for (const start of [...lanes.keys()]) {
    if (known.has(start)) continue;
    const piece = [...pieceFrom(grid, start, cell => lanes.has(cell))];
    for (const cell of piece) known.add(cell);
    const nearest = piece.reduce((best, cell) => (toStreet.far[cell] < toStreet.far[best] ? cell : best));
    if (piece.length < LEAST || toStreet.far[nearest] > MOST) for (const cell of piece) lanes.delete(cell);
    else for (const cell of wayBack(toStreet, nearest).slice(1, -1)) { lanes.set(cell, null); known.add(cell); }
  }
  makeThin(grid, lanes, cell => neighbours[cell].some(isStreet));
  return [...lanes.keys()].sort((a, b) => a - b);
}

function isOneOf(slots: readonly Slot[], { cells, own }: Laid, cell: number): boolean {
  return slots.some(slot => cells[cell] === own[cell] + SLOT[slot]);
}

function middleOf(points: readonly MapPoint[]): MapPoint {
  return { x: points.reduce((sum, { x }) => sum + x, 0) / points.length, y: points.reduce((sum, { y }) => sum + y, 0) / points.length };
}

/** Points from one to another, several to a cell. */
function pointsOn(from: MapPoint, to: MapPoint): readonly MapPoint[] {
  const count = Math.ceil(farFrom(from, to) * 4);
  return Array.from({ length: count + 1 }, (_, i) => ({ x: from.x + (to.x - from.x) * i / count, y: from.y + (to.y - from.y) * i / count }));
}
