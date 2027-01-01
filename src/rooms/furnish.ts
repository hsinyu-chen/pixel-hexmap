import { Chance } from '../random/chance.js';
import type { RoomKind } from '../room-kinds.js';
import { clamp } from '../tile-values.js';
import { overlap, type Box } from './blocks.js';
import { FURNISHINGS, TURNED, type Companion, type Family, type Furnishing, type Pick, type Side, type Spot } from './furnishings.js';
import { FACE, type RoomThing } from './house-plan.js';
import { LOOKS, PIECES, isPieceName, type PieceName } from './pieces.js';
import { SPACES } from './spaces.js';

/** The floor before a door, from the corner of the room. */
export interface Way extends Box {
  /** The side of the room that the outside is on, for a door to it. */
  readonly out?: Side;
}

export interface BareRoom {
  readonly kind: RoomKind;
  readonly width: number;
  readonly height: number;
  /** What has to stay free before its doors. */
  readonly ways: readonly Way[];
}

/** A thing before it has its look. */
type Bare = Omit<RoomThing, 'look'>;

/** How far everything is from the walls, and how much two things can hide of each other. */
const [EDGE, HIDDEN] = [2, 5];
/** What is kept free at the foot of a room for its name. */
export const NAME_ROOM = { width: 44, height: 14 } as const;
/** How much floor stays free around a thing that stands alone, and before a bar or a counter. */
const [AISLE, BEHIND] = [13, 19];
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
function isBeforeDoor(thing: Bare, { ways }: BareRoom): boolean {
  return isPieceName(thing.name) && !isFlat(thing.name) && ways.some(way => overlap(way, footOf(thing)));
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
function isStuck(thing: Bare, room: BareRoom): boolean {
  const gate = gateOf(room);
  const own = Object.values(TURNED).find(turned => Object.values(turned).includes(thing.name));
  return !!gate && !!own && (own[gate.out!] !== thing.name || offLine(footOf(thing), gate) > MOST_OFF);
}

/** How far the middle of a box is beside the way straight in by a gate. */
function offLine(box: Box, { out, ...gate }: Way): number {
  return out === 'north' || out === 'south' ? Math.abs(box.x + box.w / 2 - gate.x - gate.w / 2) : Math.abs(box.y + box.h / 2 - gate.y - gate.h / 2);
}

function namedIn(pick: Pick, family: Family): PieceName | null {
  if (typeof pick === 'string') return pick;
  const own = pick[family];
  return own === undefined ? pick.old : own;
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

/** Where a thing is seen, without the rows that another may hide. */
function bodyOf({ name, x, y }: Bare): Box {
  const [w, deep, above] = PIECES[name];
  return { x, y: y - deep - above + HIDDEN, w, h: Math.max(1, deep + above - HIDDEN) };
}

class Furnisher {
  readonly things: RoomThing[] = [];
  private readonly roll: () => number;
  private readonly lookOf: (x: number, y: number) => number;
  private readonly north: number;
  private last: Bare | null = null;

  constructor(private readonly room: BareRoom, private readonly family: Family, chance: Chance) {
    const rollAt = chance.rollsAt();
    let rolls = 0;
    this.roll = () => rollAt(rolls++, 0);
    this.lookOf = chance.rollsAt();
    this.north = SPACES[room.kind].isOutside ? EAVES : FACE;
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

  /** What goes with a thing and has room beside it. At an end of a wall it is on the side of the middle of the room. */
  private companionsOf(thing: Bare, at: Spot, companions: readonly Companion[]): readonly Bare[] {
    const [width] = PIECES[thing.name];
    const isMirrored = at === 'end' && thing.x + width / 2 > this.room.width / 2;
    const group = [thing];
    for (const [other, x, y] of companions) {
      const name = this.named(other);
      const beside = name && { name, x: thing.x + (isMirrored ? width - x - PIECES[name][0] : x), y: thing.y + y };
      if (beside && this.canStand(beside, group, 'free')) group.push(beside);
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
   */
  private placeFor(name: PieceName, at: Spot, companions: readonly Companion[], n: number): readonly Bare[] {
    const [w, deep, above] = PIECES[name];
    const { width, height } = this.room;
    const roll = this.roll();
    const isWest = roll < 0.5 === (n % 2 === 0);
    const atWall = Math.max(this.north + deep + 1, deep + above - 4);
    const span = (from: number, to: number, step: number) => Array.from({ length: Math.max(0, Math.floor((to - from) / step) + 1) }, (_, i) => from + i * step);
    const columns = span(EDGE + 1, width - w - EDGE - 1, 2);
    const middle = (width - w) / 2;
    const places = (): readonly { readonly x: number; readonly y: number; readonly cost: number }[] => {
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
          return columns.flatMap(x => span(this.north + deep + 2, height - EDGE - 1, 2).map(y => ({ x, y, cost: (gate ? offLine({ x, y: y - deep, w, h: deep }, gate) * 4 : 0) + Math.abs(x - middle) + Math.abs(y - (height + this.north + deep) / 2) })));
        }
        case 'rows': {
          const [across, down] = [w + 12, deep + above + (name === 'schoolDesk' ? 10 : 14)];
          const count = Math.floor((width - 2 * EDGE + 12 - 12) / across);
          const from = Math.round((width - count * across + 12) / 2);
          return span(0, count - 1, 1).flatMap(i => span(this.north + deep + above + 11, height - 12, down).map(y => ({ x: from + i * across, y, cost: y * 1000 + i })));
        }
        case 'corner': return columns.flatMap(x => span(this.north + deep + 8, height - EDGE - 1, 3).map(y => ({ x, y, cost: Math.min(x + (isWest ? 0 : 9), width - w - x + (isWest ? 9 : 0)) * 1.6 + (height - y) })));
        case 'free': return columns.flatMap(x => span(this.north + deep + (above === 0 ? 3 : 10), height - (above === 0 ? 4 : 8), above === 0 ? 2 : 4).map(y => ({ x, y, cost: -Math.min(this.clearance({ name, x, y }), companions.length > 0 ? 17 : 22) * 2 + Math.abs(x - middle) * 0.25 + Math.abs(y - (height + this.north + deep) / 2) * 0.3 + this.roll() * 14 })));
      }
    };
    let best: readonly Bare[] = [];
    // The larger a companion is, the more it is missed.
    const all = companions.reduce((sum, [other]) => sum + widthOf(this.named(other)), widthOf(name));
    let [found, most] = [0, 0];
    for (const { x, y } of [...places()].sort((a, b) => a.cost - b.cost || a.y - b.y || a.x - b.x)) {
      const thing = { name, x, y };
      if (!this.canStand(thing, [], at)) continue;
      const group = this.companionsOf(thing, at, companions);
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

  /** How far a thing is from the next one and from the walls. */
  private clearance(thing: Bare): number {
    const own = footOf(thing);
    return Math.min(own.x, this.room.width - own.x - own.w, own.y - this.north, this.room.height - own.y - own.h, ...this.things.filter(({ name }) => !isFlat(name)).map(footOf).map(other => Math.max(other.x - own.x - own.w, own.x - other.x - other.w, other.y - own.y - own.h, own.y - other.y - other.h)));
  }

  /** @param group What it goes with: the first of these it may touch. */
  private canStand(thing: Bare, group: readonly Bare[], at: Spot): boolean {
    const { width, height, ways } = this.room;
    const [foot, body] = [footOf(thing), bodyOf(thing)];
    if (foot.x < EDGE || foot.x + foot.w > width - EDGE || foot.y < this.north || thing.y > height - EDGE) return false;
    const isAlone = group.length === 0;
    const things = [...this.things, ...group];
    const others = things.filter(other => other !== group[0] && (!isAlone || at !== 'corner' ? isFlat(other.name) === isFlat(thing.name) : true));
    if (isFlat(thing.name)) return !(isAlone ? things : others).some(other => overlap(footOf(other), foot));
    if (isAlone && at === 'free' && this.clearance(thing) < AISLE) return false;
    if (things.some(({ name, x, y }) => USED.includes(name) && overlap({ x, y, w: PIECES[name][0], h: BEFORE }, foot))) return false;
    if (others.some(other => overlap(footOf(other), foot) || overlap(bodyOf(other), body)) || ways.some(way => overlap(way, foot))) return false;
    return (!isAlone || !overlap(this.nameRoom(), body)) && this.canWalk([...things, thing]);
  }

  private nameRoom(): Box {
    const { width, height } = this.room;
    const w = Math.min(NAME_ROOM.width, width - 24);
    return { x: Math.round((width - w) / 2), y: height - NAME_ROOM.height, w, h: NAME_ROOM.height };
  }

  /** Whether one can walk from every door of the room to every other. */
  private canWalk(things: readonly Bare[]): boolean {
    const { width, height, ways } = this.room;
    if (ways.length < 2) return true;
    const [cols, rows] = [Math.floor(width / SQUARE), Math.floor((height - this.north) / SQUARE)];
    const taken = new Uint8Array(cols * rows);
    const cellsOf = ({ x, y, w, h }: Box, grown: number) => {
      const cells: number[] = [];
      for (let row = Math.max(0, Math.floor((y - grown - this.north) / SQUARE)); row < Math.min(rows, Math.ceil((y + h + grown - this.north) / SQUARE)); row++) {
        for (let col = Math.max(0, Math.floor((x - grown) / SQUARE)); col < Math.min(cols, Math.ceil((x + w + grown) / SQUARE)); col++) cells.push(row * cols + col);
      }
      return cells;
    };
    for (const thing of things) if (!isFlat(thing.name)) for (const cell of cellsOf(footOf(thing), BODY)) taken[cell] = 1;
    const doors = ways.map(way => cellsOf(way, 0));
    for (const cell of doors.flat()) taken[cell] = 0;
    const open = [...doors[0]];
    for (const cell of open) taken[cell] = 2;
    for (const cell of open) {
      const col = cell % cols;
      for (const next of [col > 0 ? cell - 1 : -1, col < cols - 1 ? cell + 1 : -1, cell - cols, cell + cols]) {
        if (next < 0 || next >= taken.length || taken[next] !== 0) continue;
        taken[next] = 2;
        open.push(next);
      }
    }
    return doors.every(cells => cells.some(cell => taken[cell] === 2));
  }
}
