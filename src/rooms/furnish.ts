import { Chance } from '../random/chance.js';
import type { RoomKind } from '../room-kinds.js';
import { clamp } from '../tile-values.js';
import { overlap, type Box } from './blocks.js';
import { FURNISHINGS, TURNED, namedIn, type Companion, type Family, type Furnishing, type Pick, type Side, type Spot } from './furnishings.js';
import { FACE, type RoomThing } from './house-plan.js';
import { LOOKS, PIECES, isPieceName, type PieceName } from './pieces.js';
import { SPACES } from './spaces.js';

/** The floor before a door, from the corner of the room. */
export interface Way extends Box {
  /** The side of the room that the outside is on, for a door to it. */
  readonly out?: Side;
  /** Whether it is the way itself, such as stairs or a hole in the floor, which nothing may hide and no rug lies on. */
  readonly isHole?: boolean;
}

export interface BareRoom {
  readonly kind: RoomKind;
  readonly width: number;
  readonly height: number;
  /** What has to stay free before its doors. */
  readonly ways: readonly Way[];
  /** The sides of it that have the outside behind them. */
  readonly outer: readonly Side[];
}

/** A thing before it has its look. */
export type Bare = Omit<RoomThing, 'look'>;

/** Where a thing stands. */
type Place = Omit<Bare, 'name'>;

/** How far everything is from the walls, and how much two things can hide of each other. */
const [EDGE, HIDDEN] = [2, 5];
/** What is kept free at the foot of a room for its name. */
export const NAME_ROOM = { width: 44, height: 14 } as const;
/** How much floor stays free around a thing that stands alone, and before a bar or a counter. */
const [AISLE, BEHIND] = [13, 19];
/** How much of it is enough where a thing has to be there and there is not as much. */
const TIGHT = 4;
/** How wide the squares are by which it is found out whether one can walk from door to door, and how much room one needs beside things. */
const [SQUARE, BODY] = [4, 2];
/** What one stands before to use it, and how much floor stays free there. */
const USED: readonly PieceName[] = ['stove', 'range', 'forge', 'hearth', 'altar', 'boiler', 'wardrobe', 'cabinet', 'fridge'];
const BEFORE = 9;
/** Among how many places for a thing the one is picked that most of its companions have room at. */
const PLACES = 90;
/** How far beside the middle of a gate something can be and still get out. */
const MOST_OFF = 6;
/** How many pixels from the north the floor of a place outside is hidden by the house. */
export const EAVES = 12;

/** How much of a room in the north is its wall, or hidden by the house. */
export function northOf(kind: RoomKind): number {
  return SPACES[kind].isOutside ? EAVES : FACE;
}

/** Puts things in a room. Those that it has already stay, but for what stands before a door or what one drives that cannot get out, and unless it would lose what tells what it is for, such as its bed. */
export function furnished(room: BareRoom, family: Family, chance: Chance, things: readonly RoomThing[] | null): readonly RoomThing[] {
  if (things) {
    const first = FURNISHINGS[room.kind].map(({ piece }) => namedIn(piece, family)).find(name => name !== null);
    const isFirst = ({ name }: Bare) => !!first && turnsOf(first).includes(name);
    const kept = things.filter(thing => !isBeforeDoor(thing, room) && !isStuck(thing, room));
    if (kept.some(isFirst) || !things.some(isFirst)) return kept;
  }
  const furnisher = new Furnisher(room, family, chance);
  for (const furnishing of FURNISHINGS[room.kind]) furnisher.add(furnishing);
  return furnisher.things;
}

/** Never so for one that is not known, from a later version: it is not drawn. */
export function isBeforeDoor(thing: Bare, { ways }: BareRoom): boolean {
  return isPieceName(thing.name) && ways.some(way => isInWay(way, standingOf(thing)));
}

function isInWay(way: Way, { foot, body, isLow }: Standing): boolean {
  return way.isHole ? overlap(way, foot) || overlap(way, body) : !isLow && overlap(way, foot);
}

function gateOf({ ways }: BareRoom): Way | undefined {
  return ways.find(({ out }) => out);
}

/** All names of a piece, of which each thing that one drives has several. */
function turnsOf(name: PieceName): readonly PieceName[] {
  return Object.values(TURNED[name] ?? { south: name });
}

/** What one drives as it is when it faces the gate, and any other piece as it is. */
function facing(name: PieceName, room: BareRoom): PieceName {
  return TURNED[name]?.[gateOf(room)?.out ?? 'south'] ?? name;
}

/** Whether it is something that one drives which the gate is not before. */
export function isStuck(thing: Bare, room: BareRoom): boolean {
  const gate = gateOf(room);
  const own = Object.values(TURNED).find(turned => Object.values(turned).includes(thing.name));
  return !!gate && !!own && (own[gate.out!] !== thing.name || offLine(footOf(thing), gate) > MOST_OFF);
}

/** How far the middle of a box is beside the way straight in by a gate. */
function offLine(box: Box, { out, ...gate }: Way): number {
  return out === 'north' || out === 'south' ? Math.abs(box.x + box.w / 2 - gate.x - gate.w / 2) : Math.abs(box.y + box.h / 2 - gate.y - gate.h / 2);
}

function isFlat(name: PieceName): boolean {
  return PIECES[name][2] === 0;
}

function footOf({ name, x, y }: Bare): Box {
  const [w, h] = PIECES[name];
  return { x, y: y - h, w, h };
}

function widthOf(name: string | null): number {
  return name !== null && isPieceName(name) ? PIECES[name][0] : 0;
}

/** A thing with the floor that it takes, where it is seen, whether it lies flat, and the floor that one uses it from. */
interface Standing {
  readonly foot: Box;
  readonly body: Box;
  readonly isLow: boolean;
  readonly front: Box | null;
}

function standingOf(thing: Bare): Standing {
  const { name, x, y } = thing;
  return { foot: footOf(thing), body: bodyOf(thing), isLow: isFlat(name), front: USED.includes(name) ? { x, y, w: PIECES[name][0], h: BEFORE } : null };
}

/** Where a thing is seen, without the rows that another may hide. */
function bodyOf({ name, x, y }: Bare): Box {
  const [w, deep, above] = PIECES[name];
  return { x, y: y - deep - above + HIDDEN, w, h: Math.max(1, deep + above - HIDDEN) };
}

interface RankedPlace extends Place {
  readonly cost: number;
}

const isBetter = (a: RankedPlace, b: RankedPlace) => (a.cost - b.cost || a.y - b.y || a.x - b.x) < 0;

/** The places from the one of the least cost on, of which mostly one of the first will do: `heap` is not sorted for them. */
function* bestFirst(heap: RankedPlace[]): Generator<RankedPlace> {
  const settle = (from: number) => {
    for (let at = from, best = at; ; at = best) {
      for (const child of [2 * at + 1, 2 * at + 2]) if (child < heap.length && isBetter(heap[child], heap[best])) best = child;
      if (best === at) return;
      [heap[at], heap[best]] = [heap[best], heap[at]];
    }
  };
  for (let at = (heap.length >> 1) - 1; at >= 0; at--) settle(at);
  while (heap.length > 0) {
    yield heap[0];
    const last = heap.pop()!;
    if (heap.length === 0) return;
    heap[0] = last;
    settle(0);
  }
}

export class Furnisher {
  readonly things: RoomThing[];
  private readonly roll: () => number;
  private readonly lookOf: (x: number, y: number) => number;
  private readonly north: number;
  private last: Bare | null = null;
  private aisle: number = AISLE;
  private known: readonly Standing[] = [];
  private floor: { readonly count: number; readonly taken: Uint8Array; readonly way: Uint8Array | null } | null = null;
  private readonly clearances = new Map<string, { count: number; readonly least: Float64Array }>();

  /** @param kept What stands in the room already. */
  constructor(private readonly room: BareRoom, private readonly family: Family, chance: Chance, kept: readonly RoomThing[] = []) {
    this.things = [...kept];
    const rollAt = chance.rollsAt();
    let rolls = 0;
    this.roll = () => rollAt(rolls++, 0);
    this.lookOf = chance.rollsAt();
    this.north = northOf(room.kind);
  }

  add({ piece, at, times = 1, each, with: companions = [] }: Furnishing): void {
    const name = this.named(piece);
    if (!name) return;
    const { width, height } = this.room;
    const most = each ? clamp(Math.round(width * (height - this.north) / each), 1, times) : times;
    for (let n = 0; n < most; n++) {
      let group = this.placeFor(name, at, companions, n);
      // What is left of a wall with doors can be too short.
      if (group.length === 0 && at === 'end' && n === 0) group = this.placeFor(name, 'corner', companions, n);
      if (group.length === 0) return;
      // What belongs together looks alike.
      const look = Math.floor(this.lookOf(this.things.length, 0) * LOOKS);
      this.things.push(...group.map(thing => ({ ...thing, look })));
      this.last = group[0];
    }
  }

  /**
   * Puts a piece in the room that was told to be there, at the first of `spots` that there is room at, with what goes with it, where need be closer to the others than is usual. Tells whether there was.
   * `near` is where it stood before, which it goes as near to as it can, and `look` the one that it had.
   */
  put(piece: PieceName, companions: readonly Companion[], spots: readonly Spot[], of: number, { near, look = Math.floor(this.lookOf(of, 1) * LOOKS) }: { readonly near?: Place; readonly look?: number }): boolean {
    const name = facing(piece, this.room);
    let most: readonly Bare[] = [];
    for (const aisle of [AISLE, TIGHT]) {
      this.aisle = aisle;
      for (const at of spots) {
        const group = most.length > companions.length ? most : this.placeFor(name, at, companions, of, { isTold: true, near });
        if (group.length > most.length) most = group;
      }
    }
    this.things.push(...most.map(thing => ({ ...thing, look, of })));
    return most.length > 0;
  }

  /** What goes with a thing and has room beside it. At an end of a wall it is on the side of the middle of the room, but for seats that were told, which are the same on both sides. */
  private companionsOf(thing: Bare, at: Spot, companions: readonly Companion[], isTold: boolean): readonly Bare[] {
    const [width] = PIECES[thing.name];
    const isMirrored = !isTold && at === 'end' && thing.x + width / 2 > this.room.width / 2;
    const group = [thing];
    for (const [other, x, y] of companions) {
      const name = this.named(other);
      const beside = name && { name, x: thing.x + (isMirrored ? width - x - PIECES[name][0] : x), y: thing.y + y };
      if (beside && (isTold ? this.hasPlace(beside, group, 'free') : this.canStand(beside, group, 'free'))) group.push(beside);
    }
    return group;
  }

  private named(pick: Pick): PieceName | null {
    const name = namedIn(pick, this.family);
    return name && facing(name, this.room);
  }

  /**
   * The best place for a piece, with what goes with it there; empty where it has none.
   * @param n How many of its kind came before it: of those in the corners every other one goes to the other side.
   * `near` is what it goes as near to as it can, wherever it would be best. For one that `isTold` it is found out only for all of the group whether one can still walk through the room, which is faster.
   */
  private placeFor(name: PieceName, at: Spot, companions: readonly Companion[], n: number, { isTold = false, near }: { readonly isTold?: boolean; readonly near?: Place } = {}): readonly Bare[] {
    const [w, deep, above] = PIECES[name];
    const { width, height } = this.room;
    const roll = this.roll();
    const isWest = roll < 0.5 === (n % 2 === 0);
    const atWall = Math.max(this.north + deep + 1, deep + above - 4);
    const span = (from: number, to: number, step: number) => Array.from({ length: Math.max(0, Math.floor((to - from) / step) + 1) }, (_, i) => from + i * step);
    const columns = span(EDGE + 1, width - w - EDGE - 1, 2);
    const middle = (width - w) / 2;
    // Where something stands already is no place, which is found out for all of them at once.
    const onFloor = (from: number, step: number, costAt: (x: number, y: number) => number) => {
      const rows = span(this.north + deep + from, height - EDGE - 1, step);
      const clear = isFlat(name) ? null : this.clearancesOf(name, columns, rows);
      return columns.flatMap((x, i) => rows.flatMap((y, j) => (clear && clear[i * rows.length + j] < 0 ? [] : [{ x, y, cost: costAt(x, y) }])));
    };
    const places = (): readonly RankedPlace[] => {
      switch (at) {
        case 'end': return columns.map(x => ({ x, y: atWall, cost: Math.min(x + (roll < 0.5 ? 0 : 7), width - w - x + (roll < 0.5 ? 7 : 0)) }));
        case 'middle': return columns.map(x => ({ x, y: atWall, cost: Math.abs(x - middle) }));
        case 'wall': return columns.map(x => ({ x, y: atWall, cost: this.gapCost(x, w) + 10 * Math.abs(x / width - roll) }));
        case 'before': {
          const { last } = this;
          const own = last ? last.x + (PIECES[last.name][0] - w) / 2 : middle;
          return columns.map(x => ({ x, y: (last?.y ?? this.north + 5) + BEHIND + deep + 11, cost: Math.abs(x - own) }));
        }
        case 'gate': {
          const gate = gateOf(this.room);
          return onFloor(2, 2, (x, y) => (gate ? offLine({ x, y: y - deep, w, h: deep }, gate) * 4 : 0) + Math.abs(x - middle) + Math.abs(y - (height + this.north + deep) / 2));
        }
        case 'rows': {
          const [across, down] = [w + 12, deep + above + (name === 'schoolDesk' ? 10 : 14)];
          const count = Math.floor((width - 2 * EDGE + 12 - 12) / across);
          const from = Math.round((width - count * across + 12) / 2);
          return span(0, count - 1, 1).flatMap(i => span(this.north + deep + above + 11, height - 12, down).map(y => ({ x: from + i * across, y, cost: y * 1000 + i })));
        }
        case 'corner': return onFloor(8, 3, (x, y) => Math.min(x + (isWest ? 0 : 9), width - w - x + (isWest ? 9 : 0)) * 1.6 + (height - y));
        case 'centre': return onFloor(10, 3, (x, y) => Math.abs(x - middle) + Math.abs(y - (height + this.north + deep) / 2));
        case 'window': {
          // With what goes with it: that is to have room between it and the wall.
          const all = [[0, 0, w, deep], ...companions.map(([other, left, foot]) => [left, foot, ...PIECES[this.named(other) ?? name]])];
          const [west, east, south] = [Math.min(...all.map(([left]) => left)), Math.max(...all.map(([left, , wide]) => left + wide)), Math.max(...all.map(([, foot]) => foot))];
          const far = { north: (_: number, y: number) => y - deep - this.north, west: (x: number) => x + west, east: (x: number) => width - x - east, south: (_: number, y: number) => height - y - south };
          const sides = this.room.outer.filter(side => side !== 'north');
          const fromWall = (x: number, y: number) => Math.min(...(sides.length > 0 ? sides : ['north'] as const).map(side => Math.abs(far[side](x, y) - EDGE)));
          return onFloor(10, 3, (x, y) => fromWall(x, y) * 3 + Math.abs(x - middle) * 0.2);
        }
        case 'free': {
          const isLow = isFlat(name);
          const rows = span(this.north + deep + (isLow ? 3 : 10), height - (isLow ? 4 : 8), isLow ? 2 : 4);
          const clear = this.clearancesOf(name, columns, rows);
          return columns.flatMap((x, i) => rows.flatMap((y, j) => {
            const [roll, far] = [this.roll(), clear[i * rows.length + j]];
            return isLow || far >= this.aisle ? [{ x, y, cost: -Math.min(far, companions.length > 0 ? 17 : 22) * 2 + Math.abs(x - middle) * 0.25 + Math.abs(y - (height + this.north + deep) / 2) * 0.3 + roll * 14 }] : [];
          }));
        }
      }
    };
    let best: readonly Bare[] = [];
    // The larger a companion is, the more it is missed.
    const all = companions.reduce((sum, [other]) => sum + widthOf(this.named(other)), widthOf(name));
    let [found, most] = [0, 0];
    for (const { x, y } of bestFirst(near ? places().map(place => ({ ...place, cost: Math.abs(place.x - near.x) + Math.abs(place.y - near.y) })) : [...places()])) {
      const thing = { name, x, y };
      if (!(isTold ? this.hasPlace(thing, [], at) : this.canStand(thing, [], at))) continue;
      const group = this.companionsOf(thing, at, companions, isTold);
      // Where there is no way through even without it, as after a new door, it cannot block one.
      if (isTold && this.ground.way && !this.canWalk(group)) continue;
      const count = group.reduce((sum, one) => sum + widthOf(one.name) * (overlap(this.nameRoom(), bodyOf(one)) ? 0.7 : 1), 0);
      if (count > most) [best, most] = [group, count];
      if (most === all || ++found === PLACES) break;
    }
    return best;
  }

  /** Gaps at the wall that are too narrow for anything look like a mistake. */
  private gapCost(x: number, w: number): number {
    const gaps = this.things.map(footOf).filter(({ y }) => y <= this.north + 2).flatMap(other => [x - other.x - other.w, other.x - x - w]).filter(gap => gap >= 0);
    const gap = Math.min(x, this.room.width - x - w, ...gaps);
    return gap > 3 && gap < 11 ? 6 : 0;
  }

  /** What stands in the room, as it is asked for at each place that something could be. */
  private get standing(): readonly Standing[] {
    if (this.known.length !== this.things.length) this.known = this.things.map(standingOf);
    return this.known;
  }

  /** The {@link clearance} of a piece at each place of some columns and rows. Each thing in the room is reckoned with once, however many of the piece are put in after each other. */
  private clearancesOf(name: PieceName, columns: readonly number[], rows: readonly number[]): Float64Array {
    const places = `${name} ${rows[0]} ${rows.length}`;
    const own = this.clearances.get(places) ?? { count: 0, least: Float64Array.from(columns.flatMap(x => rows.map(y => this.clearanceFrom([], standingOf({ name, x, y }))))) };
    this.clearances.set(places, own);
    const added = this.standing.slice(own.count);
    own.count = this.things.length;
    if (added.length > 0) columns.forEach((x, i) => rows.forEach((y, j) => (own.least[i * rows.length + j] = Math.min(own.least[i * rows.length + j], this.clearanceFrom(added, standingOf({ name, x, y }))))));
    return own.least;
  }

  /** How far a thing is from the next one and from the walls. */
  private clearance(thing: Standing): number {
    return this.clearanceFrom(this.standing, thing);
  }

  private clearanceFrom(others: readonly Standing[], { foot }: Standing): number {
    let least = Math.min(foot.x, this.room.width - foot.x - foot.w, foot.y - this.north, this.room.height - foot.y - foot.h);
    for (const { foot: other, isLow } of others) if (!isLow) least = Math.min(least, Math.max(other.x - foot.x - foot.w, foot.x - other.x - other.w, other.y - foot.y - foot.h, foot.y - other.y - other.h));
    return least;
  }

  private canStand(thing: Bare, group: readonly Bare[], at: Spot): boolean {
    return this.hasPlace(thing, group, at) && (isFlat(thing.name) || this.canWalk([...group, thing]));
  }

  /** @param group What it goes with: the first of these it may touch. */
  private hasPlace(thing: Bare, group: readonly Bare[], at: Spot): boolean {
    const { width, height, ways } = this.room;
    const own = standingOf(thing);
    const { foot, body, isLow } = own;
    if (foot.x < EDGE || foot.x + foot.w > width - EDGE || foot.y < this.north || thing.y > height - EDGE) return false;
    const isAlone = group.length === 0;
    if (!isLow && isAlone && at === 'free' && this.clearance(own) < this.aisle) return false;
    // What is low can lie under what is not, where there is no floor without anything on it.
    const isBlocked = (other: Standing) => (isLow ? isAlone && this.aisle === AISLE || other.isLow : isAlone && at === 'corner' || !other.isLow) && (overlap(other.foot, foot) || !isLow && overlap(other.body, body));
    const isBefore = ({ front }: Standing) => !isLow && front !== null && overlap(front, foot);
    for (const other of this.standing) if (isBlocked(other) || isBefore(other)) return false;
    for (const [i, one] of group.entries()) {
      const other = standingOf(one);
      if (i > 0 && isBlocked(other) || isBefore(other)) return false;
    }
    return !ways.some(way => isInWay(way, own)) && (isLow || !(isAlone && overlap(this.nameRoom(), body)));
  }

  private nameRoom(): Box {
    const { width, height } = this.room;
    const w = Math.min(NAME_ROOM.width, width - 24);
    return { x: Math.round((width - w) / 2), y: height - NAME_ROOM.height, w, h: NAME_ROOM.height };
  }

  /** Whether one can walk from every door of the room to every other with more things in it. */
  private canWalk(more: readonly Bare[]): boolean {
    if (this.doorways.length < 2) return true;
    const { taken, way } = this.ground;
    if (!way) return false;
    const cells = more.flatMap(thing => (isFlat(thing.name) ? [] : this.squaresOf(footOf(thing), BODY)));
    if (!cells.some(cell => way[cell])) return true;
    const now = taken.slice();
    for (const cell of cells) now[cell] = 1;
    return this.wayIn(now) !== null;
  }

  /** The squares of the floor that something stands on, and a way from door to door, which there may not be. */
  private get ground(): { readonly taken: Uint8Array; readonly way: Uint8Array | null } {
    if (this.floor?.count !== this.things.length) {
      const taken = new Uint8Array(this.squares.cols * this.squares.rows);
      for (const way of this.room.ways) if (way.isHole) for (const cell of this.squaresOf(way, 0)) taken[cell] = 1;
      for (const thing of this.things) if (isPieceName(thing.name) && !isFlat(thing.name)) for (const cell of this.squaresOf(footOf(thing), BODY)) taken[cell] = 1;
      this.floor = { count: this.things.length, taken, way: this.wayIn(taken.slice()) };
    }
    return this.floor;
  }

  /** The floor before each door and before stairs, without these. */
  private get doorways(): readonly Way[] {
    return this.room.ways.filter(({ isHole }) => !isHole);
  }

  private get squares(): { readonly cols: number; readonly rows: number } {
    return { cols: Math.floor(this.room.width / SQUARE), rows: Math.floor((this.room.height - this.north) / SQUARE) };
  }

  private squaresOf({ x, y, w, h }: Box, grown: number): readonly number[] {
    const { cols, rows } = this.squares;
    const cells: number[] = [];
    for (let row = Math.max(0, Math.floor((y - grown - this.north) / SQUARE)); row < Math.min(rows, Math.ceil((y + h + grown - this.north) / SQUARE)); row++) {
      for (let col = Math.max(0, Math.floor((x - grown) / SQUARE)); col < Math.min(cols, Math.ceil((x + w + grown) / SQUARE)); col++) cells.push(row * cols + col);
    }
    return cells;
  }

  /** The squares of a way between all doors over those that are not `taken`, which is changed, or null where there is none. Before a door the floor is free. */
  private wayIn(taken: Uint8Array): Uint8Array | null {
    const { cols } = this.squares;
    const doors = this.doorways.map(way => this.squaresOf(way, 0));
    for (const cell of doors.flat()) taken[cell] = 0;
    const from = new Int32Array(taken.length).fill(-1);
    // A yard that is all there is has no door.
    const open = [...doors[0] ?? []];
    for (const cell of open) from[cell] = cell;
    for (const cell of open) {
      const col = cell % cols;
      for (const next of [col > 0 ? cell - 1 : -1, col < cols - 1 ? cell + 1 : -1, cell - cols, cell + cols]) {
        if (next < 0 || next >= taken.length || taken[next] !== 0 || from[next] >= 0) continue;
        from[next] = cell;
        open.push(next);
      }
    }
    const way = new Uint8Array(taken.length);
    for (const cells of doors) {
      let cell = cells.find(one => from[one] >= 0);
      if (cell === undefined) return null;
      for (; !way[cell]; cell = from[cell]) way[cell] = 1;
    }
    return way;
  }
}
