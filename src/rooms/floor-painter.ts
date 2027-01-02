import { Chance } from '../random/chance.js';
import type { Around } from './arounds.js';
import { hash } from '../tile-noise.js';
import { clamp } from '../tile-values.js';
import { FACE, OUTER_FACE, WALL, type FloorPlan, type PlannedDoor, type PlannedRoom } from './house-plan.js';
import { PICTURES } from './piece-pictures.js';
import { PIECES, isPieceName } from './pieces.js';
import { RoomCanvas, rgb, toned, type Texture } from './room-canvas.js';
import type { RoomLook } from './room-looks.js';
import { SPACES } from './spaces.js';
import type { WallJoke } from './wall-jokes.js';
import { collar, daylight, doorAcross, doorDown, flight, gate, opening, wallLight, wallPicture, windowAside, windowNorth, windowSouth } from './wall-pictures.js';

/** What a picture of a floor shows besides the rooms, by the ids of these. One that this floor does not have is left out. */
export interface FloorMarks {
  /** The room that somebody is in: it is lit, with a frame. */
  readonly here?: string;
  /** Rooms of which nothing shows: they are black. When that is so is up to you, as when nobody has been there. */
  readonly hidden?: readonly string[];
  /** The room that is picked: it has a white frame. */
  readonly chosen?: string;
  /** What is around the house; what is usual for its style when left out. */
  readonly around?: Around;
  /** Rooms without the jokes that are hidden on the walls, for where nothing is to smile about; `true` is for all. */
  readonly noJokes?: true | readonly string[];
}

/** What is around a floor, above it and under it. */
export interface Levels {
  readonly isUnder: boolean;
  readonly ground: Texture;
  /** The rooms of the floors under it whose roofs are seen beside it. */
  readonly roofed: readonly PlannedRoom[];
  readonly isUp: boolean;
  readonly isDown: boolean;
}

/** A stretch of a wall. */
interface Span {
  readonly from: number;
  readonly to: number;
}

/** How much ground is around a house: in the north and at the sides, and in the south, where its wall is seen. */
const [AROUND, SOUTH] = [20, 34];
/** What is at a pixel, if it is no room: those are their place in the plan. */
const [GROUND, WALLS] = [-1, -2];
/** How wide a window is and how much wall there is between two; how wide what hangs on a wall is, and how far it is from the next. */
const [WINDOW, APART, HUNG, HANGING_APART] = [16, 34, 14, 34];
const ASIDE = 18;
/** How many rooms have a joke, if there is room for it on their wall. */
const JOKING = 0.5;

/** A joke, and how far to the right it is to hang. */
interface Told {
  readonly joke: WallJoke;
  readonly where: number;
}

export class FloorPainter {
  private readonly canvas: RoomCanvas;
  private readonly at: Int16Array;
  /** Where the roofs of lower floors are. */
  private readonly roofs: Uint8Array;
  private readonly rooms: readonly PlannedRoom[];
  private readonly doors: readonly PlannedDoor[];
  private readonly told: ReadonlyMap<number, Told>;

  constructor({ rooms, doors }: FloorPlan, private readonly look: RoomLook, jokes: readonly WallJoke[], seed: string, private readonly levels: Levels) {
    [this.rooms, this.doors] = [rooms, doors];
    this.told = toldIn(rooms, jokes, seed);
    const [west, north] = [Math.min(...rooms.map(({ x }) => x)) - AROUND, Math.min(...rooms.map(({ y }) => y)) - AROUND];
    const [width, height] = [Math.max(...rooms.map(room => room.x + room.width)) + AROUND - west, Math.max(...rooms.map(room => room.y + room.height)) + SOUTH - north];
    this.canvas = new RoomCanvas(west, north, width, height, rgb(look.ink));
    this.at = new Int16Array(width * height).fill(GROUND);
    this.roofs = new Uint8Array(width * height);
    for (const { x, y, width: wide, height: high } of levels.roofed) {
      const [left, right] = [x - WALL - west, x + wide + WALL - west].map(at => clamp(at, 0, width));
      for (let row = Math.max(0, y - WALL - north); row < Math.min(height, y + high + WALL - north); row++) this.roofs.fill(1, row * width + left, row * width + right);
    }
  }

  painted({ here, hidden = [], chosen, noJokes = [] }: FloorMarks): RoomCanvas {
    const { canvas, rooms, doors } = this;
    this.fill();
    for (const [i] of rooms.entries()) this.paintFloor(i);
    this.paintWalls();
    rooms.forEach((room, i) => this.isOutside(i) || this.paintShade(room));
    rooms.forEach(({ id }, i) => this.isOutside(i) || this.paintOpenings(i, noJokes !== true && (id === null || !noJokes.includes(id))));
    for (const door of doors) this.paintDoor(door);
    for (const room of rooms) if (room.kind === 'stairs') this.paintStairs(room);
    this.paintThings(hidden);
    for (const room of rooms) {
      if (room.id === null) continue;
      if (hidden.includes(room.id)) canvas.rect(room.x, room.y, room.width, room.height, '#000000');
      if (room.id === here) {
        canvas.rect(room.x, room.y, room.width, room.height, '#ffd678', 0.16);
        for (const inset of [0, 1]) canvas.frame(room.x + inset, room.y + inset, room.width - 2 * inset, room.height - 2 * inset, '#ffce54');
      }
      if (room.id === chosen) {
        const first = room.id === here ? 2 : 0;
        for (const inset of [first, first + 1]) canvas.frame(room.x + inset, room.y + inset, room.width - 2 * inset, room.height - 2 * inset, '#ffffff');
      }
    }
    return canvas;
  }

  private isOutside(i: number): boolean {
    return !!SPACES[this.rooms[i].kind].isOutside;
  }

  private whatIs(x: number, y: number): number {
    const { west, north, pixels: { width, height } } = this.canvas;
    const [column, row] = [x - west, y - north];
    return column < 0 || row < 0 || column >= width || row >= height ? GROUND : this.at[row * width + column];
  }

  private isBuilt(x: number, y: number): boolean {
    const what = this.whatIs(x, y);
    return what === WALLS || what >= 0 && !this.isOutside(what);
  }

  /** Finds what is at each pixel. */
  private fill(): void {
    const { west, north, pixels: { width } } = this.canvas;
    const mark = ({ x, y, width: w, height: h }: PlannedRoom, grown: number, what: number) => {
      for (let row = y - grown; row < y + h + grown; row++) this.at.fill(what, (row - north) * width + x - grown - west, (row - north) * width + x + w + grown - west);
    };
    this.rooms.forEach((room, i) => this.isOutside(i) && mark(room, WALL / 2, i));
    this.rooms.forEach((room, i) => this.isOutside(i) || mark(room, WALL, WALLS));
    this.rooms.forEach((room, i) => this.isOutside(i) || mark(room, 0, i));
    const { corner } = this.look.wall;
    if (!corner) return;
    const far = (x: number, y: number, dx: number, dy: number) => {
      let steps = 1;
      while (steps <= corner && this.isBuilt(x + dx * steps, y + dy * steps)) steps++;
      return steps;
    };
    const cut = [...this.at.keys()].filter(cell => {
      if (this.at[cell] !== WALLS) return false;
      const [x, y] = [cell % width + west, Math.floor(cell / width) + north];
      return Math.min(far(x, y, -1, 0), far(x, y, 1, 0)) + Math.min(far(x, y, 0, -1), far(x, y, 0, 1)) <= corner;
    });
    for (const cell of cut) this.at[cell] = GROUND;
  }

  private floorOf({ kind }: PlannedRoom): Texture {
    return this.look.floors[SPACES[kind].floor];
  }

  private faceOf({ kind }: PlannedRoom): Texture {
    return SPACES[kind].floor === 'wet' ? this.look.wetFace ?? this.look.face : this.look.face;
  }

  private paintFloor(i: number): void {
    const room = this.rooms[i];
    const { x, y, width, height } = room;
    if (this.isOutside(i)) return this.canvas.surface(x - WALL / 2, y - WALL / 2, width + WALL, height + WALL, this.floorOf(room), { x, y });
    const face = this.faceOf(room);
    this.canvas.surface(x, y + FACE, width, height - FACE, this.floorOf(room), { x, y: y + FACE });
    this.canvas.surface(x, y, width, FACE, (column, row) => face(x + column, row));
  }

  /** The ground, the upper edges of the walls, and what is seen of them from outside. */
  private paintWalls(): void {
    const { canvas, look: { wall, roof }, levels: { ground } } = this;
    const { west, north, pixels: { width, height } } = canvas;
    const [out, dark, post] = [rgb(wall.out), toned(wall.out, 0.62), wall.post === undefined ? null : rgb(wall.post)];
    for (let y = north; y < north + height; y++) for (let x = west; x < west + width; x++) if (this.whatIs(x, y) === GROUND && !this.isRoof(x, y)) canvas.dot(x, y, ground(x, y));
    this.paintRoofs(roof);
    for (let y = north; y < north + height; y++) {
      for (let x = west; x < west + width; x++) {
        if (this.whatIs(x, y) !== WALLS) continue;
        const isEdge = [[-1, 0], [1, 0], [0, -1], [0, 1]].some(([dx, dy]) => this.whatIs(x + dx, y + dy) !== WALLS);
        canvas.dot(x, y, isEdge ? canvas.ink : this.whatIs(x, y - 2) !== WALLS || this.whatIs(x - 2, y) !== WALLS ? wall.edge : wall.top);
        if (this.isBuilt(x, y + 1)) continue;
        for (let down = 1; down <= OUTER_FACE && !this.isBuilt(x, y + down); down++) {
          const isPost = post && (x % 26 + 26) % 26 < 3;
          canvas.dot(x, y + down, down === OUTER_FACE ? canvas.ink : down > OUTER_FACE - 3 ? dark : isPost ? post : down < 3 ? toned(out, 0.8) : out);
        }
        for (let down = OUTER_FACE + 1; down < OUTER_FACE + 7 && !this.isBuilt(x + 3, y + down); down++) canvas.shade(x + 3, y + down, 1, 1, 0.28);
      }
    }
  }

  private isRoof(x: number, y: number): boolean {
    const { west, north, pixels: { width, height } } = this.canvas;
    const [column, row] = [clamp(x - west, 0, width - 1), clamp(y - north, 0, height - 1)];
    return this.roofs[row * width + column] === 1;
  }

  /** The roofs of lower floors, where this one leaves them free: darker than what is on it, with an edge and a shadow on the ground. */
  private paintRoofs(roof: Texture): void {
    const { canvas } = this;
    const { west, north, pixels: { width, height } } = canvas;
    const isSeen = (x: number, y: number) => this.whatIs(x, y) === GROUND;
    for (let y = north; y < north + height; y++) {
      for (let x = west; x < west + width; x++) {
        if (!isSeen(x, y)) continue;
        if (!this.isRoof(x, y)) {
          if (this.isRoof(x - 3, y - 4)) canvas.shade(x, y, 1, 1, 0.24);
          continue;
        }
        const isEdge = [[-1, 0], [1, 0], [0, -1], [0, 1]].some(([dx, dy]) => isSeen(x + dx, y + dy) && !this.isRoof(x + dx, y + dy));
        canvas.dot(x, y, isEdge ? canvas.ink : toned(roof(x, y), 0.84));
      }
    }
  }

  private paintShade({ x, y, width, height }: PlannedRoom): void {
    this.canvas.shade(x, y + FACE, width, 2, 0.3);
    this.canvas.shade(x, y + FACE + 2, width, 3, 0.14);
    this.canvas.shade(x, y + FACE + 5, 3, height - FACE - 5, 0.16);
  }

  /** The stretches of a wall, from `from` to `to`, where `isFree`. */
  private spans(from: number, to: number, isFree: (at: number) => boolean): readonly Span[] {
    const spans: Span[] = [];
    let start = from;
    for (let at = from; at <= to; at++) {
      if (at < to && isFree(at)) continue;
      if (at > start) spans.push({ from: start, to: at });
      start = at + 1;
    }
    return spans;
  }

  /** Windows, and what hangs on the walls between them. */
  private paintOpenings(i: number, hasJokes: boolean): void {
    const { canvas, look, doors } = this;
    const room = this.rooms[i];
    const { kind, x, y, width, height, things } = room;
    const hasWindows = !this.levels.isUnder && !!SPACES[kind].hasWindows;
    const isGround = (column: number, row: number) => !this.isBuilt(column, row);
    const isDoor = (isAcross: boolean, line: number, at: number, room_: number) => doors.some(door => door.isAcross === isAcross && (isAcross ? door.y : door.x) === line && at > (isAcross ? door.x : door.y) - room_ && at < (isAcross ? door.x : door.y) + door.length + room_);
    const isCovered = (at: number, down: number) => things.some(thing => {
      if (!isPieceName(thing.name)) return false;
      const [wide, deep, above] = PIECES[thing.name];
      return thing.y - deep - above < down && at >= x + thing.x - 2 && at < x + thing.x + wide + 2;
    });
    const isWall = (at: number, down = 15) => !isDoor(true, y - WALL, at, 4) && !isCovered(at, down) && !(kind === 'stairs' && at < x + 34);
    const joke = hasJokes ? this.paintJoke(i, this.spans(x + 3, x + width - 3, at => isWall(at, FACE - 2))) : null;
    const isBare = (at: number) => isWall(at) && !(joke && at > joke.from - 4 && at < joke.to + 3);
    const north = hasWindows ? this.spans(x + 3, x + width - 3, at => isBare(at) && isGround(at, y - WALL - 1)).flatMap(span => spread(span, WINDOW + 6, APART).map(at => at + 3)) : [];
    for (const at of north) {
      windowNorth(canvas, at, y, look);
      daylight(canvas, at, y + FACE + 1, Math.min(22, height - FACE - 6));
    }
    const isPlain = ['hard', 'wet', 'grate'].includes(SPACES[kind].floor);
    const hung = this.spans(x + 3, x + width - 3, at => isBare(at) && !north.some(window => at > window - 9 && at < window + WINDOW + 8)).flatMap(span => spread(span, HUNG, HANGING_APART));
    const first = hash(x, y, 61) > 0.5 ? 1 : 0;
    for (const [n, at] of hung.slice(0, isPlain ? 1 : hung.length).entries()) {
      if (look.hanging.light !== 'none' && (isPlain || n % 2 === first)) wallLight(canvas, at + 7, y, look);
      else if (!isPlain) wallPicture(canvas, at, y, look);
    }
    if (!hasWindows) return;
    const south = y + height;
    for (const at of this.spans(x + 4, x + width - 4, at => isGround(at, south + WALL + 1) && !isDoor(true, south, at, 5)).flatMap(span => spread(span, WINDOW + 2, APART))) windowSouth(canvas, at, south, WINDOW + 2, look);
    for (const [line, beyond] of [[x - WALL, x - WALL - 1], [x + width, x + width + WALL]]) {
      for (const at of this.spans(y + FACE + 2, y + height - 4, row => isGround(beyond, row) && !isDoor(false, line, row, 4)).flatMap(span => spread(span, ASIDE, 2 * APART))) windowAside(canvas, line, at, ASIDE, look);
    }
  }

  /** Hangs the joke of a room on its wall, as near as there is room for it to where it is to be, and tells where that is. */
  private paintJoke(i: number, free: readonly Span[]): Span | null {
    const told = this.told.get(i);
    if (!told) return null;
    const { joke: { width, draw }, where } = told;
    const { x, y, width: long } = this.rooms[i];
    const wish = Math.round(x + where * (long - width));
    const at = free.filter(({ from, to }) => to - from > width + 1).map(({ from, to }) => clamp(wish, from + 1, to - width - 1)).sort((a, b) => Math.abs(a - wish) - Math.abs(b - wish))[0];
    if (at === undefined) return null;
    draw(this.canvas, at, y, this.look.paint);
    return { from: at, to: at + width };
  }

  private paintDoor(door: PlannedDoor): void {
    const { canvas, rooms } = this;
    const { between: [a, b], isAcross, x, y, length, isOpen } = door;
    const both = b === null ? [rooms[a]] : [rooms[a], rooms[b]];
    if (both.every(({ kind }) => SPACES[kind].isOutside)) return;
    const { metal } = this.look.paint;
    const form = both.some(({ kind }) => kind === 'cell') ? 'bars' : door.by ? 'iron' : null;
    const look: RoomLook = form ? { ...this.look, door: { ...this.look.door, form, color: metal } } : this.look;
    const south = both.find(room => room.y === y + WALL);
    const isOuter = isAcross && (!south || !!SPACES[south.kind].isOutside);
    const floor = this.floorOf(rooms[a]);
    if (isOpen) {
      const isLevel = !isAcross && both.length > 1 && both[0].y === both[1].y && both[0].height === both[1].height;
      const face = this.faceOf(rooms[a]);
      opening(canvas, door, floor, isOuter, isLevel ? face : null);
    } else if (isAcross) doorAcross(canvas, x, y, length, isOuter, look);
    else doorDown(canvas, x, y, length, floor, look);
    if (door.by === 'dock') collar(canvas, door, isAcross ? y < rooms[a].y ? 'north' : 'south' : x < rooms[a].x ? 'west' : 'east', look);
  }

  private paintStairs({ x, y, width }: PlannedRoom): void {
    const { isUp, isDown } = this.levels;
    if (isUp || !isDown) flight(this.canvas, x + 6, y + FACE - 12, true, this.look);
    if (isDown) flight(this.canvas, x + width - 26, y + FACE + 3, false, this.look);
  }

  private paintThings(hidden: readonly string[]): void {
    const { canvas, look: { paint } } = this;
    // What is higher than a wall would be seen behind a hidden room.
    const things = this.rooms.filter(({ id }) => id === null || !hidden.includes(id)).flatMap(room => room.things.flatMap(({ name, x, y, look }) => (isPieceName(name) ? [{ name, look, x: room.x + x, y: room.y + y, isFlat: PIECES[name][2] === 0 }] : [])));
    for (const { name, x, y, look } of things.sort((a, b) => Number(b.isFlat) - Number(a.isFlat) || a.y - b.y)) PICTURES[name](canvas, x, y, paint, look);
    this.rooms.forEach((room, i) => this.isOutside(i) && this.paintRail(room));
    for (const door of this.doors) if (door.exit !== undefined && this.isOutside(door.between[0])) gate(canvas, door, door.by === 'dock' ? paint.metal : paint.wood);
  }

  /** What is around a place outside, where it has no wall of the house. */
  private paintRail({ kind, x, y, width, height }: PlannedRoom): void {
    const { canvas, look: { paint } } = this;
    const color = kind === 'balcony' ? paint.white : paint.stone;
    const isOpen = (column: number, row: number) => !this.isBuilt(column, row) && !this.rooms.some((_, i) => this.whatIs(column, row) === i);
    for (const column of [x - 3, x + width]) {
      for (const { from, to } of this.spans(y - 3, y + height + 3, row => isOpen(column < x ? column - 1 : column + 3, row))) canvas.plate(column, from, 3, to - from, color);
    }
    for (const { from, to } of this.spans(x - 3, x + width + 3, column => isOpen(column, y - 4))) canvas.plate(from, y - 3, to - from, 3, color);
    const south = y + height;
    for (const { from, to } of this.spans(x - 3, x + width + 3, column => isOpen(column, south + 4) && (kind === 'balcony' || Math.abs(column - x - width / 2) > 12))) {
      canvas.plate(from, south - 1, to - from, 4, color);
      for (let at = from + 2; at < to - 1; at += 5) canvas.rect(at, south + 3, 2, 7, toned(color, 0.85));
      canvas.rect(from, south + 10, to - from, 1, canvas.ink);
    }
  }
}

/** The jokes of the rooms that have one, by their places. Which one goes by the room alone, and of rooms with the same the first has it: so a room keeps its own while the house grows. */
function toldIn(rooms: readonly PlannedRoom[], jokes: readonly WallJoke[], seed: string): ReadonlyMap<number, Told> {
  const told = new Map<number, Told>();
  for (const [i, { id, kind, x, y }] of rooms.entries()) {
    // These two can get their id long after they have their place.
    const own = kind === 'corridor' || kind === 'stairs' ? `${kind} ${x} ${y}` : id;
    const rollAt = new Chance(`${seed} ${own}`).rollsAt();
    const joke = jokes[Math.floor(rollAt(1, 0) * jokes.length)];
    if (rollAt(0, 0) < JOKING && !SPACES[kind].isOutside && ![...told.values()].some(other => other.joke === joke)) told.set(i, { joke, where: rollAt(2, 0) });
  }
  return told;
}

/** Where things of a width begin that are spread over a stretch of wall. */
function spread({ from, to }: Span, width: number, apart: number): readonly number[] {
  const room = to - from;
  const count = Math.floor((room + apart) / (width + apart));
  const many = count === 0 && room >= width ? 1 : count;
  const gap = (room - many * width) / (many + 1);
  return Array.from({ length: many }, (_, i) => Math.round(from + gap * (i + 1) + width * i));
}
