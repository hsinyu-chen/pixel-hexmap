import { centerAt, farFrom, type MapPoint } from '../hex-layout.js';
import { UNSEEN } from '../hex-map.js';
import type { Laid } from './closer-cells.js';
import { putGroup } from './closer-groups.js';
import type { CloserJob } from './closer-job.js';
import { SLOT, type Slot } from './closer-looks.js';
import { QUARTER_PLANS, type Landmark } from './closer-quarters.js';
import { TAKEN, isFreeFor } from './closer-taken.js';
import { landmarkOf, type Ward } from './closer-wards.js';
import { stepsFrom } from './grid.js';

/** How many kilometres it is at least from the landmark of a quarter to that of a ward in it. */
const APART = 0.7;
/** How many cells it is at least from the middle of a group of buildings to that of a ward with a landmark. */
const BY_GROUP = 6;
/** How far a pond goes, as a share of the lawn that it is in. */
const POND = 0.45;
/** How many cells from the middle of its ground a building stands at most. */
const OFF = 2;
/** How many cells it is at least from one jetty to the next. */
const BERTHS = 5;
/** How far the edge of a ground goes in and out, as a share of its size. */
const RAGGED = 0.3;

/** Puts the groups of buildings into a part where all else is, and the landmarks of the quarters and the wards that have none: they give way to it, and nothing has a place of its own there that the settings do not know. */
export function addLandmarks(laid: Laid, { quarters, groups = [], landings, cellSize, by }: Pick<CloserJob, 'quarters' | 'groups' | 'landings' | 'cellSize' | 'by'>): void {
  const { grid, cellAt, cells, taken, own, builtAt, quarterAt, quarterKindAt, mainKindOf, wardAt, rollAt, flatAt, crookedSpot, waterAt, off } = laid;
  const put = (cell: number, slot: Slot, as: number) => {
    cells[cell] = own[cell] + SLOT[slot];
    taken[cell] = as;
  };
  const inGroups = new Set(groups.flatMap(group => putGroup(laid, group)));
  const wards = new Map<string, readonly [town: number, ward: Ward]>();
  const quays: number[] = [];
  for (let cell = 0; cell < grid.count; cell++) {
    const kind = taken[cell] === TAKEN.houses ? quarterKindAt(cell) : null;
    if (kind === null) continue;
    const ward = wardAt(cell);
    wards.set(ward.key, [builtAt(cell), ward]);
    if (kind === 'harbour' && grid.neighbours[cell].some(beside => waterAt(beside) !== null)) quays.push(cell);
  }
  for (const cell of quays) put(cell, 'road', TAKEN.ground);
  const atFerries = new Set(landings.map(({ at }) => cellAt(at)).flatMap(cell => (cell === null ? [] : [cell, ...grid.neighbours[cell]])));
  const berths = new Set(quays.flatMap(cell => grid.neighbours[cell].filter(beside => waterAt(beside) !== null && taken[beside] !== TAKEN.road && cells[beside] !== UNSEEN && !atFerries.has(beside))));
  const isFirst = (cell: number) => [...stepsFrom(grid, cell, BERTHS - 1).keys()].every(other => other === cell || !berths.has(other) || rollAt(other) > rollAt(cell));
  for (const cell of [...berths].filter(isFirst)) put(cell, 'jetty', taken[cell]);

  /** `quarter` is the one of the town that it is in, or -1: nothing of it is in another. */
  const add = (town: number, quarter: number, middle: MapPoint, { building, ground, far, hasPond }: Landmark) => {
    const target = cellAt(crookedSpot(middle));
    if (target === null) return;
    const isOurs = (cell: number) => !inGroups.has(cell) && (taken[cell] === TAKEN.houses || taken[cell] === TAKEN.ground) && builtAt(cell) === town && quarterAt(cell, town) === quarter && quarterKindAt(cell) !== null;
    const around = [...stepsFrom(grid, target, Math.ceil(far * (1 + RAGGED) * by / cellSize) + 1).keys()].filter(isOurs);
    const farTo = (cell: number) => farFrom(flatAt(cell), middle) * cellSize * (1 + off[cell] * RAGGED);
    for (const cell of around.filter(one => farTo(one) < far)) put(cell, hasPond && farTo(cell) < far * POND ? 'lake' : ground, TAKEN.ground);
    const stand = building && [...stepsFrom(grid, target, OFF).keys()].find(cell => isOurs(cell) && isFreeFor(grid, taken, cell));
    if (building && stand !== undefined) put(stand, building, TAKEN.building);
  };
  const mains = quarters.map(mainKindOf);
  quarters.forEach(({ town, middle, hasGroup }, i) => {
    const landmark = mains[i] && !hasGroup && QUARTER_PLANS[mains[i]].landmarks[0];
    if (landmark) add(town, i, middle, landmark);
  });
  for (const [, [town, ward]] of [...wards].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const at = cellAt(crookedSpot(ward.middle));
    const kind = at === null || taken[at] === TAKEN.ground || builtAt(at) !== town ? null : quarterKindAt(at);
    const landmark = kind && landmarkOf(kind, ward);
    const isBySaid = quarters.some((quarter, i) => mains[i] !== null && quarter.town === town && farFrom(quarter.middle, ward.middle) * cellSize < APART);
    const isByGroup = groups.some(group => farFrom(centerAt(...group.at), centerAt(...crookedSpot(ward.middle))) < BY_GROUP);
    if (landmark && !isBySaid && !isByGroup) add(town, quarterAt(at!, town), ward.middle, landmark);
  }
  for (let cell = 0; cell < grid.count; cell++) {
    const slot = taken[cell] === TAKEN.houses && isFreeFor(grid, taken, cell) ? amongHouses(laid, cell) : undefined;
    if (slot) put(cell, slot, TAKEN.building);
  }
}

/** The building that stands among houses in a cell that is free for one; undefined for none. */
export function amongHouses({ grid, amongAt, rollAt }: Laid, cell: number): Slot | undefined {
  const roll = rollAt(cell);
  return grid.neighbours[cell].every(beside => rollAt(beside) < roll) ? amongAt(cell).find(({ upTo }) => 1 - roll < upTo)?.slot : undefined;
}
