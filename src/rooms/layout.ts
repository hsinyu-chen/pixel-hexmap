import type { Chance } from '../random/chance.js';
import type { RoomKind } from '../room-kinds.js';
import { clamp } from '../tile-values.js';
import { around, canJoin, doorIn, hasRoomForDoor, isOver, overlap, sharedWall, type Block, type Box, type SharedWall } from './blocks.js';
import type { RoomSide } from '../room-ways.js';
import { MAIN_KINDS, SPACES, type Space } from './spaces.js';
import type { Ties } from './ties.js';

export interface WantedRoom {
  /** null for a corridor that nobody told of and that lost its place. */
  readonly id: string | null;
  readonly kind: RoomKind;
  /** How large it is to be, unless it is as any of its kind. */
  readonly space?: Pick<Space, 'across' | 'deep'>;
  /** Whether that is what it was told to be, and not what it needs for its things. */
  readonly isSized?: boolean;
  /** What lies above or under it that stairs lead to, and so has to be over or under a part of it. */
  readonly over?: readonly Box[];
}

/** Where a room was told to be: next to another, on a side of that, or on a side of the house. Nothing is in the `middle` beside another. */
export interface Wish {
  readonly beside?: string;
  readonly side?: RoomSide;
}

const spaceOf = ({ kind, space }: WantedRoom) => space ?? SPACES[kind];

export interface WantedFloor {
  readonly isGround: boolean;
  /** Which rooms were told to be joined. */
  readonly ties: Ties;
  /** How many doors to other places a room is still to get, by its `id`. */
  readonly doorsToOpen: ReadonlyMap<string, number>;
  /** What was told of where the rooms are that are wanted, by their `id`. */
  readonly wishes: ReadonlyMap<string, Wish>;
  /** What has its place already. */
  readonly placed: readonly Block[];
  readonly wanted: readonly WantedRoom[];
  /** Where the stairwell is on the other floors, or whether there is one at all. */
  readonly stairs: Box | boolean;
  /** What has to stay free, such as the ground before a door to the outside. */
  readonly free: readonly Box[];
  /** Whether there is room for a door in a wall of a room, beside what has to stay free in that, such as its stairs. */
  readonly canOpen: (wall: SharedWall, room: Block) => boolean;
  /** What the other floors cover, which this one does not go far past. */
  readonly under: Box | null;
}

/** How many doors a room can have besides its own, for those that lead on. */
const DOORS: Partial<Record<RoomKind, number>> = { corridor: 99, courtyard: 7, hall: 5, living: 4, shop: 3, bar: 3, entrance: 2, stairs: 2, dining: 1 };
/** From how many rooms on a floor has a corridor besides its main room. */
const MANY = 5;
/** How long the stretch is by which a corridor grows. */
const STRETCH = 12;
/** What a place costs, in steps of the outside of the house: for each step that the house gets wider or deeper, that the room is not as large as usual, and that is left to chance; for a gap too narrow for anything; for a wall that is nearly in line with another; for a balcony behind the house, where nothing of its rail is seen, and an entrance there; and for a door to what it is not best beside. A place between parts of the floor that have no way to each other, as after a room was dropped somewhere, is worth a long way. So is a room that is not where it was told to be. */
const COST = { wider: 0.7, size: 0.55, chance: 2.5, gap: 9, uneven: 2.2, other: 5, down: 1.5, behind: 8, between: 40, wish: 90 } as const;
const NARROW = 4;
/** How long the sides of a small room are. */
const SMALL = 8;
/** How far from the middle of a house a room is that is on one side of it. */
const ASIDE = 0.3;
/** How wide and how deep the ground is that stays free before a door to another place. */
const DOOR_GROUND = 4;
/** How wide and how deep a corridor is at least that is only a way between two parts of a floor, and how long it can be. */
const [WAY_ACROSS, WAY_DEEP, WAY_LONG] = [5, 7, 30];

/** Finds a place for all rooms of a floor, each beside one that it can have its door to. What has its place keeps it. */
export function laidOut(floor: WantedFloor, chance: Chance): readonly Block[] {
  return new Layout(floor, chance).blocks;
}

class Layout {
  readonly blocks: Block[];
  private readonly rollAt;
  private readonly free: Box[];
  /** The ground before the doors that lead to other places. */
  private readonly exits: Box[] = [];
  /** Where the walls are that go down the plan, and those that go across it. */
  private lefts: ReadonlySet<number> = new Set();
  private tops: ReadonlySet<number> = new Set();
  private parts: readonly (readonly Block[])[] = [];

  constructor(private readonly floor: WantedFloor, chance: Chance) {
    this.rollAt = chance.rollsAt();
    this.blocks = [...floor.placed];
    this.free = [...floor.free];
    for (const block of this.blocks) this.keepExits(block);
    const wanted = this.inOrder([...floor.wanted].sort((a, b) => Number(!a.over) - Number(!b.over) || SPACES[a.kind].rank - SPACES[b.kind].rank));
    this.begin(wanted);
    this.addStairs();
    if (!this.has('corridor') && !wanted.some(({ kind }) => kind === 'corridor') && this.isLarge()) this.addCorridor();
    for (const room of wanted) this.add(room);
    // Where a room that others are inside of is closed in by them, the way leads to one of these.
    for (let way = this.way(); way; way = this.way()) this.blocks.push(way);
  }

  private has(kind: RoomKind): boolean {
    return this.blocks.some(block => block.kind === kind);
  }

  /** Whether there are many rooms that go to a corridor, which those do not that were told to be joined to others. */
  private isLarge(): boolean {
    const all = [...this.blocks, ...this.floor.wanted];
    const isTied = ({ id }: Pick<Block, 'id'>) => all.some(other => this.floor.ties.between(id, other.id) !== null);
    return all.filter(room => !MAIN_KINDS.some(main => main === room.kind) && room.kind !== 'stairs' && !isTied(room)).length >= MANY;
  }

  /** Rooms in their order, but each after the one that it is inside. One that is to lie next to another comes as soon as that is there, and those that were told to be joined come before others, which then have to go where there is room. */
  private inOrder(rooms: readonly WantedRoom[]): WantedRoom[] {
    const [left, ordered] = [[...rooms], [] as WantedRoom[]];
    const find = (id: string | null | undefined) => left.find(room => room.id !== null && room.id === id);
    const outerOf = ({ id }: WantedRoom) => find(this.floor.ties.insideOf(id));
    const besideOf = ({ id }: WantedRoom) => this.wishOf(id)?.beside;
    const isTied = ({ id: own }: WantedRoom, others: readonly Pick<Block, 'id'>[]) => others.some(({ id }) => this.floor.ties.between(own, id) !== null);
    const all = [...this.blocks, ...rooms];
    const isJoined = (room: WantedRoom) => !!room.over || isTied(room, all);
    while (left.length > 0) {
      let next = left.find(room => ordered.some(({ id }) => id !== null && id === besideOf(room)) && !isTied(room, left)) ?? left.find(isJoined) ?? left[0];
      const seen = new Set<WantedRoom>();
      for (let at: WantedRoom | undefined = next; at && !seen.has(at); at = outerOf(at) ?? (isJoined(at) ? undefined : find(besideOf(at)))) seen.add(next = at);
      for (let outer = outerOf(next); outer; outer = outerOf(outer)) next = outer;
      left.splice(left.indexOf(next), 1);
      ordered.push(next);
    }
    return ordered;
  }

  /** Whether a room is not next to the one that it was told to be next to, or on another side of it. */
  private isOffWish({ id, ...own }: Block): boolean {
    const { beside, side } = this.wishOf(id) ?? {};
    const other = this.blocks.find(block => beside !== undefined && block.id === beside);
    return !!other && (!sharedWall(own, other) || !!side && offSide(own, other, side, 1) > 0);
  }

  /** A place next to the room that it was told to be next to, if its first one is not there and it loses none of its ties by that: these go before a wish. */
  private nearer(room: WantedRoom, first: Block): Block {
    if (!this.isOffWish(first)) return first;
    const wished = this.bestFor(room, 'wish', room.over?.filter(box => isOver(first, box)));
    return wished && this.tiesAt(wished) >= this.tiesAt(first) ? wished : first;
  }

  /** To how many of those that a room was told to be joined to it can have its door from a place. */
  private tiesAt(block: Block): number {
    return this.blocks.filter(other => this.floor.ties.between(block.id, other.id) !== null && doorIn(block, other) && this.floor.canOpen(sharedWall(block, other)!, other)).length;
  }

  private wishOf(id: string | null): Wish | undefined {
    return id === null ? undefined : this.floor.wishes.get(id);
  }

  /** The first room of a floor that has none yet: takes it out of `wanted`. */
  private begin(wanted: WantedRoom[]): void {
    const { stairs, isGround } = this.floor;
    if (typeof stairs === 'object' && !this.has('stairs')) this.blocks.push({ id: null, kind: 'stairs', ...stairs });
    if (wanted.length === 0 || this.blocks.some(({ kind }) => kind !== 'stairs')) return;
    const main = wanted[0].over ? 0 : this.outermost(wanted, wanted.findIndex(({ kind }) => (isGround ? MAIN_KINDS.some(one => one === kind) : false) || kind === 'corridor'));
    const first = main >= 0 ? wanted.splice(main, 1)[0] : wanted.length === 1 && !stairs ? wanted.splice(0, 1)[0] : { id: null, kind: 'corridor' as const };
    if (this.blocks.length > 0 || first.over) {
      this.place(first);
      if (first.kind !== 'entrance') this.keepFront(this.blocks[this.blocks.length - 1]);
      return;
    }
    this.blocks.push(this.alone(first));
    this.keepFront(this.blocks[0]);
    this.keepExits(this.blocks[0]);
  }

  /** A room on a floor that has no other yet, or beside all of them where it has no place at any. */
  private alone(room: WantedRoom): Block {
    const all = this.blocks.length > 0 ? around(this.blocks) : null;
    const corner = all ? { x: all.x + all.w, y: all.y } : room.over?.[0];
    const { across: [, w], deep: [, h] } = spaceOf(room);
    return { id: room.id, kind: room.kind, x: corner?.x ?? 0, y: corner?.y ?? 0, w: room.kind === 'corridor' ? this.corridorLength(room) : w, h };
  }

  /** The room that one goes through first to get to another, by its place, which can be that itself. */
  private outermost(rooms: readonly WantedRoom[], at: number): number {
    const outer = at < 0 ? -1 : rooms.findIndex(({ id }) => id !== null && id === this.floor.ties.insideOf(rooms[at].id));
    return outer < 0 ? at : this.outermost(rooms, outer);
  }

  private addStairs(): void {
    if (this.floor.stairs === true && !this.has('stairs')) this.place({ id: null, kind: 'stairs' });
  }

  private add(room: WantedRoom): void {
    const own = room.id === null ? -1 : this.blocks.findIndex(({ id, kind }) => id === null && kind === room.kind);
    if (own < 0) return this.place(room);
    this.blocks[own] = { ...this.blocks[own], id: room.id };
    this.keepExits(this.blocks[own]);
  }

  /** As long as it was told, or as half of the rooms that are to lie along it, of which there are some on both sides, and as it takes for its things. */
  private corridorLength({ space, isSized }: WantedRoom): number {
    if (space && isSized) return space.across[1];
    const along = this.floor.wanted.filter(({ kind }) => !SPACES[kind].leadsOn).reduce((sum, room) => sum + spaceOf(room).across[1], 0);
    const [least, , most] = SPACES.corridor.across;
    return Math.max(space?.across[1] ?? 0, clamp(Math.ceil(along / 2) + 2, least, most));
  }

  private addCorridor(): void {
    const ends = this.blocks.filter(({ kind }) => kind === 'corridor').flatMap(({ x, y, w, h }) => [x + w, x - STRETCH].map(at => ({ id: null, kind: 'corridor' as const, x: at, y, w: STRETCH, h })));
    const end = ends.find(block => this.isFree(block));
    if (end) this.blocks.push(end);
    else this.place({ id: null, kind: 'corridor' });
  }

  private place(room: WantedRoom): void {
    const { over = [] } = room;
    let best: Block | null = null;
    // Where it cannot be over all that it has stairs to, it is over one of them.
    for (const some of over.length > 1 ? [over, ...over.map(box => [box])] : over.length > 0 ? [over] : []) best ??= this.bestFor(room, 'told', some) ?? this.bestFor(room, true, some) ?? this.middleOver(room, some);
    best ??= this.bestFor(room, 'told') ?? this.bestFor(room, true);
    if (!best && this.blocks.length > 0 && room.kind !== 'corridor' && room.kind !== 'stairs') {
      this.addCorridor();
      best = this.bestFor(room, true);
    }
    best ??= this.bestFor(room, false) ?? this.alone(room);
    best = this.nearer(room, best);
    this.blocks.push(best);
    if (room.kind === 'entrance' || room.kind === 'airlock') this.keepFront(best);
    this.keepExits(best);
  }

  /** The place for a room where the most of it is over what its stairs lead to, which need not be beside any other. */
  private middleOver(room: WantedRoom, over: readonly Box[]): Block | null {
    const { across, deep } = spaceOf(room);
    const [w, h] = [room.kind === 'corridor' ? this.corridorLength(room) : across[1], deep[1]];
    const [{ x: west, y: north, w: wide, h: high }] = over;
    let best: Block | null = null;
    let least = Infinity;
    for (let x = west - w; x < west + wide; x++) {
      for (let y = north - h; y < north + high; y++) {
        const block = { id: room.id, kind: room.kind, x, y, w, h };
        const off = Math.abs(2 * (x - west) + w - wide) + Math.abs(2 * (y - north) + h - high);
        if (off < least && over.every(box => isOver(block, box)) && this.isFree(block)) [best, least] = [block, off];
      }
    }
    return best;
  }

  /** Keeps the ground before the south wall of a room free, where the door to the outside is. */
  private keepFront({ kind, x, y, w, h }: Block): void {
    if (!this.floor.isGround) return;
    if (kind === 'entrance') this.free.length = this.floor.free.length;
    this.free.push({ x: x + Math.floor(w / 2) - 2, y: y + h, w: 4, h: 4 });
  }

  /** Keeps ground free for each door of a room that leads to another place, best in the south. */
  private keepExits({ id, x, y, w, h }: Block): void {
    const along = (from: number, long: number) => Array.from({ length: Math.max(0, long - DOOR_GROUND + 1) }, (_, i) => from + i);
    for (let left = id === null ? 0 : this.floor.doorsToOpen.get(id) ?? 0; left > 0; left--) {
      const corners = [...along(x, w).map(at => [at, y + h]), ...[x + w, x - DOOR_GROUND].flatMap(at => along(y + 4, h - 4).map(row => [at, row])), ...along(x, w).map(at => [at, y - DOOR_GROUND])];
      const ground = corners.map(([left, top]): Box => ({ x: left, y: top, w: DOOR_GROUND, h: DOOR_GROUND })).find(box => this.isFree(box));
      if (ground) this.exits.push(ground);
    }
  }

  private isFree(box: Box): boolean {
    return !this.blocks.some(block => overlap(block, box)) && ![...this.free, ...this.exits].some(free => overlap(free, box));
  }

  /** Finds the lines of the walls and the parts of the floor that there are now. */
  private look(canJoin = this.canJoin): void {
    this.lefts = new Set(this.blocks.flatMap(({ x, w }) => [x, x + w]));
    this.tops = new Set(this.blocks.flatMap(({ y, h }) => [y, y + h]));
    this.parts = this.partsOf(this.blocks, canJoin);
  }

  /** To how many parts of the floor a room can have a door. */
  private partsAt(block: Block, canJoin = this.canJoin): number {
    return this.parts.filter(part => part.some(other => canJoin(other, block))).length;
  }

  private readonly canJoin = (a: Block, b: Block): boolean => doorIn(a, b) && this.floor.ties.canPass(a, b, this.blocks);

  /** The blocks by where one can walk to from each. */
  private partsOf(blocks: readonly Block[], canJoin: (a: Block, b: Block) => boolean): readonly (readonly Block[])[] {
    let parts: readonly (readonly Block[])[] = [];
    for (const block of blocks) {
      const near = parts.filter(part => part.some(other => canJoin(other, block)));
      parts = [...parts.filter(part => !near.includes(part)), [block, ...near.flat()]];
    }
    return parts;
  }

  /** A corridor that is still needed: between rooms that can have a door to it, or else between any. */
  private way(): Block | null {
    return this.wayBetween(this.canJoin) ?? this.wayBetween(doorIn);
  }

  /** The smallest corridor between parts of the floor that have no way to each other, or null. */
  private wayBetween(canJoin: (a: Block, b: Block) => boolean): Block | null {
    this.look(canJoin);
    if (this.parts.length < 2) return null;
    const rows = stretches(this.tops, WAY_DEEP);
    let best: Block | null = null;
    for (const [x, w] of stretches(this.lefts, WAY_ACROSS)) {
      for (const [y, h] of rows) {
        if (best && w * h >= best.w * best.h) continue;
        const block = { id: null, kind: 'corridor' as const, x, y, w, h };
        if (this.isFree(block) && this.partsAt(block, canJoin) > 1) best = block;
      }
    }
    return best;
  }

  /** The best place for a room: beside those that it was told to be joined to, as many of them as it can, beside the one that it was told to lie next to, beside one that it can have its door to, or beside any. All that are `over` something are over that. */
  private bestFor(room: WantedRoom, hasHost: boolean | 'told' | 'wish', over: readonly Box[] = []): Block | null {
    const { id, kind } = room;
    const { ties } = this.floor;
    const tied = this.blocks.filter(other => ties.between(id, other.id) !== null);
    const { across, deep } = spaceOf(room);
    const widths = room.kind === 'corridor' ? [this.corridorLength(room)] : span(across);
    const open = this.blocks.filter(block => this.canHost(block.kind, kind) && !ties.isShut(block, this.blocks) && this.doorsOf(block) < (DOORS[block.kind] ?? 1));
    const beside = this.wishOf(id)?.beside;
    const hosts = hasHost === 'told' ? tied : hasHost === 'wish' ? this.blocks.filter(other => other.id !== null && other.id === beside) : hasHost ? open : this.blocks;
    if (hosts.length === 0) return null;
    this.look();
    let best: Block | null = null;
    let [most, least] = [0, Infinity];
    for (const host of hosts) {
      for (const w of widths) {
        for (const h of span(deep)) {
          const columns = [...this.lefts].flatMap(x => [x, x - w]);
          const rows = [...this.tops].flatMap(y => [y, y - h]);
          const places = [
            ...columns.flatMap(x => [host.y - h, host.y + host.h].map(y => ({ x, y }))),
            ...rows.flatMap(y => [host.x - w, host.x + host.w].map(x => ({ x, y }))),
          ];
          for (const at of places) {
            const block = { id, kind, ...at, w, h };
            const wall = sharedWall(block, host);
            if (!wall || hasHost && !(hasRoomForDoor(wall) && this.floor.canOpen(wall, host)) || !over.every(box => isOver(block, box)) || !this.isFree(block)) continue;
            const cost = this.costOf(block, host.kind, wall.isAcross) + COST.size * (Math.abs(w - across[1]) + Math.abs(h - deep[1]));
            const met = tied.length > 0 ? this.tiesAt(block) : 0;
            if (met > most || met === most && cost < least) [best, most, least] = [block, met, cost];
          }
        }
      }
    }
    return best;
  }

  /** How far the rooms of a floor are from where they were told to be: none of it is for one that waits for the room that it is to lie next to. */
  private wrongIn(blocks: readonly Block[]): number {
    if (this.floor.wishes.size === 0) return 0;
    const house = around(blocks);
    return blocks.reduce((sum, block) => {
      const { beside, side } = this.wishOf(block.id) ?? {};
      if (beside === undefined) return side ? sum + offSide(block, house, side, ASIDE) : sum;
      const other = blocks.find(({ id }) => id === beside);
      if (!other) return sum;
      return sum + (sharedWall(block, other) ? 0 : 1) + (side ? offSide(block, other, side, 1) : 0);
    }, 0);
  }

  /** How many rooms that are still to come would have no room where they were told to be: on a side of this one, or by it and by another that they are joined to as well. */
  private shutOut(block: Block): number {
    const isThere = (id: string) => id === block.id || this.blocks.some(other => other.id === id);
    const isOpen = (side: RoomSide, other?: Block) => alongSide(block, side).some(box => this.isFree(box) && (!other || doorIn(box, other)));
    const sides = [...this.floor.wishes].filter(([id, { beside, side }]) => side && beside === block.id && !isThere(id) && !isOpen(side));
    const between = this.floor.wanted.filter(({ id }) => id !== null && !isThere(id) && this.floor.ties.between(id, block.id) !== null
      && this.blocks.some(other => this.floor.ties.between(id, other.id) !== null && !(['north', 'east', 'south', 'west'] as const).some(side => isOpen(side, other))));
    return sides.length + between.length;
  }

  private canHost(host: RoomKind, kind: RoomKind): boolean {
    return canJoin(host, kind) && (!!SPACES[host].leadsOn || !!SPACES[kind].beside?.includes(host));
  }

  private doorsOf(block: Block): number {
    return this.blocks.filter(other => other !== block && !(SPACES[other.kind].rank < SPACES[block.kind].rank) && canJoin(other.kind, block.kind) && doorIn(other, block)).length;
  }

  private costOf(block: Block, host: RoomKind, isAcross: boolean): number {
    const { beside } = SPACES[block.kind];
    const touching = this.blocks.reduce((sum, other) => sum + (sharedWall(block, other)?.length ?? 0), 0);
    const before = around([...this.blocks, ...(this.floor.under ? [this.floor.under] : [])]);
    const after = around([before, block]);
    const gaps = this.blocks.filter(other => isNarrowGap(block, other)).length;
    const uneven = [[block.x, this.lefts], [block.x + block.w, this.lefts], [block.y, this.tops], [block.y + block.h, this.tops]] as const;
    const isBehind = (block.kind === 'balcony' || block.kind === 'entrance') && this.blocks.some(other => other.y === block.y + block.h && sharedWall(block, other));
    const pick = beside ? beside.indexOf(host) : 0;
    return 2 * (block.w + block.h - touching) + COST.wider * (after.w - before.w + after.h - before.h)
      + COST.gap * gaps + COST.uneven * uneven.filter(([at, lines]) => isNearlyIn(at, lines)).length + COST.other * (pick < 0 ? 1 : pick * 0.2) + (isAcross ? 0 : COST.down) + (isBehind ? COST.behind : 0) - COST.between * Math.max(0, this.partsAt(block) - 1) + COST.wish * (this.wrongIn([...this.blocks, block]) + this.shutOut(block)) + COST.chance * this.rollAt(block.x * 64 + block.w, block.y * 64 + block.h);
  }
}

/** How far a room is from being on a side of a box, at least as far from its middle as `least`, where 1 is the edge of it. */
function offSide(block: Box, box: Box, side: RoomSide, least: number): number {
  const east = (2 * block.x + block.w - 2 * box.x - box.w) / box.w;
  const south = (2 * block.y + block.h - 2 * box.y - box.h) / box.h;
  switch (side) {
    case 'middle': return Math.max(Math.abs(east), Math.abs(south));
    case 'east': case 'right': return Math.max(0, least - east);
    case 'west': case 'left': return Math.max(0, least + east);
    case 'south': case 'front': return Math.max(0, least - south);
    case 'north': case 'back': return Math.max(0, least + south);
  }
}

/** Where a small room can lie against a side of a box. */
function alongSide({ x, y, w, h }: Box, side: RoomSide): readonly Box[] {
  const isAcross = ['left', 'right', 'east', 'west'].includes(side);
  const spare = (isAcross ? h : w) - SMALL;
  return Array.from({ length: Math.abs(spare) + 1 }, (_, i) => Math.min(0, spare) + i).map(off => ({
    x: side === 'right' || side === 'east' ? x + w : isAcross ? x - SMALL : x + off,
    y: side === 'front' || side === 'south' ? y + h : isAcross ? y + off : y - SMALL,
    w: SMALL, h: SMALL,
  }));
}

/** From where to where something can go along a way: from one line to another, or as short as it can be to one side of a line. */
function stretches(lines: ReadonlySet<number>, least: number): readonly (readonly [from: number, length: number])[] {
  const all = [...lines];
  return all.flatMap(from => [[from, least], [from - least, least], ...all.filter(to => to - from > least && to - from <= WAY_LONG).map(to => [from, to - from] as const)] as const);
}

function span([least, , most]: readonly [number, number, number]): number[] {
  return Array.from({ length: most - least + 1 }, (_, i) => least + i);
}

/** Whether there is no wall at `at`, but one just beside that. */
function isNearlyIn(at: number, walls: ReadonlySet<number>): boolean {
  return !walls.has(at) && [-2, -1, 1, 2].some(off => walls.has(at + off));
}

/** Whether there is a gap between two blocks that nothing fits in. */
function isNarrowGap(a: Box, b: Box): boolean {
  const [across, down] = [Math.max(a.x - b.x - b.w, b.x - a.x - a.w), Math.max(a.y - b.y - b.h, b.y - a.y - a.h)];
  return across > 0 && across < NARROW && down < 0 || down > 0 && down < NARROW && across < 0;
}
