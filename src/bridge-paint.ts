import { BridgeCanvas, type Stands } from './bridge-canvas.js';
import type { BuiltForm, FormRule } from './bridge-forms.js';
import type { Footprint, StretchCells } from './bridge-line.js';
import { footprintOf } from './bridge-line.js';
import { partsOf } from './bridge-parts.js';
import type { Site, Solid, Spot } from './bridge-site.js';
import { HALF, JOINED, smooth, type Stretch } from './bridge-stretch.js';
import { cellIn } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import type { Point } from './tile-bands.js';
import type { Land } from './tile-land.js';
import type { Light } from './tile-lights.js';
import { LIT, type BridgeLook, type TileLook } from './tile-look.js';
import { hash } from './tile-noise.js';
import { BLACK, mixed, type Rgb } from './tile-pixels.js';
import { CELL_SIDE } from './tile-terms.js';
import { withGlow, type Drawn, type Picture } from './tile-sprite.js';

/** A picture of a part of a bridge, with its upper left pixel at `left`, `top`. */
export interface BridgePiece extends Picture, Stands {
  readonly left: number;
  readonly top: number;
  /** Where in the order from north to south it comes, in cells. */
  readonly order: number;
}

/** Half the length of a gate house along a bridge, which stands only where that is straight. */
const HOUSE_HALF = 6;
/** Over how much of its end a wide deck narrows to what it joins. */
const FLARE = 5;
const PLANK = { every: 3, gap: 1 } as const;
/** How dark the water is right beside a bridge to the south, and further off a large one. */
const SHADE = { beside: 0.3, far: 0.16 } as const;
/** How strongly the way over a large bridge shines at night all along it and how much more so at a lamp, how far that reaches, and how strongly the streaks on the water south of the lamps do and how wide they are. */
const LAMPLIGHT = { least: 0.16, more: 0.36, reach: 10, streak: 0.45, wide: 2 } as const;
/** How much room what stands on a bridge and beside it takes: past its deck to either side, over that, and south of its foot. */
const ROOM = { side: 9, up: 52, down: 13 } as const;
/** How many rows of the ground a piece stands on. */
const PIECE_ROWS = 4;
/** How far after the decks what stands at a hold comes in the order from north to south, so that it is over those of both stretches there. */
const LATER = 1e-6;
/** What counts as nothing beside a pixel. */
const HAIR = 1e-6;
const SALT = 171;

/** What stands on a bridge or beside it: what is built over its ground, and what is drawn once all north of its foot is, by that row. */
interface Standing {
  readonly solids: Solid[];
  readonly drawn: Map<number, ((canvas: BridgeCanvas) => void)[]>;
}

const nothing = (): Standing => ({ solids: [], drawn: new Map() });

/** Draws a stretch of a bridge that looks like `tile` and is made by `rule`. */
export class BridgePainter {
  private readonly look: BridgeLook;
  private readonly built: BuiltForm;
  private readonly side: number;
  private readonly widens: number;
  /** One pixel at {@link CELL_SIDE} a cell across and up, in pixels of the picture; along the bridge it is `side / CELL_SIDE`. */
  private readonly unit: number;
  private readonly print: Footprint;
  /** Where along it the lamps stand. */
  private readonly lamps: number[] = [];

  constructor(private readonly land: Land, private readonly tile: TileLook, private readonly rule: FormRule, private readonly stretch: Stretch, private readonly hasHold: StretchCells['hasHold']) {
    const { side, view: { widens } } = land.scene;
    this.look = tile.bridge!;
    this.built = rule.build(stretch);
    [this.side, this.widens] = [side, widens];
    this.unit = side / CELL_SIDE * widens;
    this.print = footprintOf(stretch.line, stretch.ends, side, widens, (HALF[this.look.size] + ROOM.side) * this.unit + 2);
  }

  /** Its pictures from north to south. */
  pieces(): readonly BridgePiece[] {
    const { built, stretch: { from, to, ends }, hasHold } = this;
    const [own, atHolds] = [nothing(), nothing()];
    built.furnish?.(this.siteOn(own));
    [from, to].forEach((at, i) => {
      // Its lamps light the decks on both sides of a hold.
      if (ends[i] === 'hold') built.hold?.(this.siteOn(hasHold[i] ? atHolds : nothing()), at);
    });
    return [...this.drawn(own, true), ...this.drawn(atHolds, false)];
  }

  /** The pictures of what stands on the bridge, with its deck or without. */
  private drawn({ solids, drawn }: Standing, hasDeck: boolean): readonly BridgePiece[] {
    const { print: { west, north, width, height }, unit, side, stretch: { steepest }, rule: { shape: { sinks = 0 } } } = this;
    if (!hasDeck && solids.length === 0 && drawn.size === 0) return [];
    const [up, down] = [Math.ceil(ROOM.up * unit) + 4, Math.ceil((ROOM.down + sinks * steepest) * unit) + 4];
    const canvas = new BridgeCanvas(west - 2, width + 4, up + PIECE_ROWS + down);
    const spots = solids.map(solid => ({ solid, box: this.boxOf(solid) }));
    const pieces: BridgePiece[] = [];
    for (let top = Math.floor(north / PIECE_ROWS) * PIECE_ROWS; top < north + height; top += PIECE_ROWS) {
      canvas.start(top - up);
      for (let y = top; y < top + PIECE_ROWS; y++) {
        canvas.on(y, true);
        if (hasDeck) for (let x = west; x < west + width; x++) this.ground(canvas, x, y);
        canvas.on(y, false);
        for (const { solid, box } of spots) if (y >= box.top && y < box.bottom) for (let x = box.left; x < box.right; x++) this.solid(canvas, solid, x, y);
        for (const draw of drawn.get(y) ?? []) draw(canvas);
      }
      const cut = canvas.cutStanding();
      if (!cut) continue;
      const { lit, ...shown } = cut;
      const { light } = withGlow({ pixels: shown.pixels, rim: 0, lit }, side);
      pieces.push({ ...shown, light, order: (top + PIECE_ROWS) / side + (hasDeck ? 0 : LATER) });
    }
    return pieces;
  }

  /** The index in {@link print} of a pixel that is beside the bridge; -1 for any other. */
  private indexAt(x: number, y: number): number {
    const { west, north, width, height, offs } = this.print;
    if (x < west || y < north || x >= west + width || y >= north + height) return -1;
    const i = (y - north) * width + x - west;
    return offs[i] === Infinity ? -1 : i;
  }

  /** Whether the bridge goes over a place, in this stretch or past a hold. */
  private isOver(at: number): boolean {
    const { from, to, ends } = this.stretch;
    return (at > from || ends[0] === 'hold') && (at < to || ends[1] === 'hold');
  }

  /** Whether it is this stretch that a place it goes over is in, right at a hold the one that has that. */
  private isOwn(at: number): boolean {
    const { stretch: { from, to }, hasHold } = this;
    return at >= (hasHold[0] ? from : from + HAIR) && at <= (hasHold[1] ? to : to - HAIR);
  }

  /** Whether somebody whose feet are on a pixel of the ground is on the bridge there, or on the way right before it. */
  carries(x: number, y: number): boolean {
    const i = this.indexAt(x, y);
    return this.isDeck(x, y) || (i >= 0 && !this.isOver(this.print.ats[i]) && this.isBefore(this.print.ats[i], this.print.offs[i]));
  }

  private isDeck(x: number, y: number): boolean {
    const i = this.indexAt(x, y);
    return i >= 0 && this.isOver(this.print.ats[i]) && Math.abs(this.print.offs[i]) <= this.halfAt(this.print.ats[i]);
  }

  private halfAt(at: number): number {
    const half = HALF[this.look.size];
    return half <= JOINED + 1 ? half : JOINED + 1 + (half - JOINED - 1) * smooth(this.stretch.insideAt(at) / FLARE);
  }

  /** How many pixels of the picture a height over the water at a place is over the land. */
  private overLand(at: number, up: number): number {
    return Math.round((up - this.stretch.sunkAt(at)) * this.unit);
  }

  /** The pixel of the ground at a place, `off` the middle. */
  private pixelOf(at: number, off: number): Point {
    const [x, y] = this.stretch.line.beside(at, off * this.widens);
    return [Math.floor(x * this.side + HAIR), Math.floor(y * this.side + HAIR)];
  }

  /** What there is of the bridge itself on a pixel of the ground. */
  private ground(canvas: BridgeCanvas, x: number, y: number): void {
    const { built, rule, stretch, print, unit } = this;
    const i = this.indexAt(x, y);
    if (i < 0) return;
    const [at, off] = [print.ats[i], print.offs[i]];
    if (!this.isOver(at)) {
      this.approach(canvas, x, y, at, off);
      return;
    }
    if (!this.isOwn(at)) return;
    if (built.isBoat?.(at, off)) this.boat(canvas, x, y);
    if (!this.isDeck(x, y)) {
      this.foot(canvas, x, y, at, off);
      return;
    }
    const deck = stretch.deckAt(at);
    const up = this.overLand(at, deck);
    const isFront = !this.isDeck(x, y + 1);
    if (isFront) this.front(canvas, x, y, at, deck);
    const isEdge = isFront || !this.isDeck(x - 1, y) || !this.isDeck(x + 1, y) || !this.isDeck(x, y - 1);
    const ground = this.deckOf(at, x, y);
    const top = built.deck?.(at, off, this.halfAt(at), ground) ?? ground;
    const light = this.shineOf(top) ?? this.lampLight(at);
    canvas.put(x, y - up, top, 1, light);
    if (!isFront) canvas.put(x, y - up + 1, top, 1, light);
    if (!isEdge || deck < 1) return;
    if (rule.isPlanked && unit >= 1) canvas.put(x, y - up, stretch.colors.dark);
    canvas.on(y, false);
    for (let z = 1; z <= Math.round(rule.railRises * unit); z++) {
      const color = built.rail?.(at, (z - 0.5) / unit, off > 0);
      if (color) canvas.put(x, y - up - z, color, 1, this.shineOf(color));
    }
    canvas.on(y, true);
  }

  /** A pixel of one of the boats that carry the bridge, with its hull below where it ends to the south. */
  private boat(canvas: BridgeCanvas, x: number, y: number): void {
    const { print, built, stretch: { colors: { trim, trimDark } } } = this;
    const isBoat = (aside: number, down: number) => {
      const i = this.indexAt(x + aside, y + down);
      return i >= 0 && built.isBoat!(print.ats[i], print.offs[i]);
    };
    const isHull = !isBoat(0, 1);
    canvas.put(x, y - 1, isHull || !isBoat(-1, 0) || !isBoat(1, 0) || !isBoat(0, -1) ? mixed(trim, LIT, 0.3) : trimDark);
    if (isHull) canvas.put(x, y, mixed(trim, BLACK, 0.55));
  }

  /** The side of the bridge under a pixel that its deck ends at to the south, down to the water, and what it casts on that. */
  private front(canvas: BridgeCanvas, x: number, y: number, at: number, deck: number): void {
    const { built, unit, look: { isGrand }, stretch: { colors, isLeaning } } = this;
    const sunk = this.overLand(at, 0);
    const [water, high] = [y - sunk, this.overLand(at, deck) - sunk];
    // Where the water lies lower the shore in front hides what goes down to it.
    const isSeen = (row: number) => row <= y || this.isWater(x, row);
    for (let z = 0; z < high; z++) {
      if (!isSeen(water - z)) continue;
      const color = built.side(at, (z + 0.5) / unit, deck);
      canvas.put(x, water - z, color ?? (isLeaning && z < high * 0.35 ? colors.low : colors.under), 1, this.shineOf(color));
    }
    if (high <= 0 || !isSeen(water)) return;
    const long = isGrand ? Math.round(high * 0.6) : Math.max(1, Math.round(2 * unit));
    for (let down = 1; down <= long; down++) {
      const share = !isGrand || down <= high * 0.35 ? SHADE.beside : SHADE.far;
      canvas.put(x, water + down, BLACK, share, this.streakAt(x, water + down, at, down / long, share));
    }
    const pier = isLeaning ? built.pier?.(at) : null;
    if (!pier) return;
    const foot = this.footRows(pier, at);
    for (let down = 1; down <= foot; down++) {
      if (isSeen(water + down)) canvas.put(x, water + down, down === foot ? colors.outline : built.side(at, 0.5, deck) ?? colors.dark);
    }
  }

  /** How many rows further south than the water at a place that of the southern end of the pier there is: it stands on level ground. */
  private footRows([from, to]: readonly [number, number], at: number): number {
    const { uy } = this.stretch.line.at(at);
    return Math.round(Math.abs((uy > 0 ? to : from) - at) * Math.abs(uy) * this.unit) + 1;
  }

  /** What stands out into the water on either side of the bridge; what is behind that it hides itself. */
  private foot(canvas: BridgeCanvas, x: number, y: number, at: number, off: number): void {
    const { built, unit, stretch } = this;
    if (!built.foot) return;
    const deck = stretch.deckAt(at);
    const water = y - this.overLand(at, 0);
    for (let z = 0; z < Math.round(deck * unit); z++) {
      const color = built.foot(at, Math.abs(off) - this.halfAt(at), (z + 0.5) / unit, deck, Math.sign(off));
      if (!color) break;
      canvas.put(x, water - z, color);
    }
  }

  /** The way that comes up to the bridge past its end, over the edges that the water beside it gives that; its markings go on up to the bridge. */
  private approach(canvas: BridgeCanvas, x: number, y: number, at: number, off: number): void {
    const { land } = this;
    if (!this.isBefore(at, off)) return;
    const terrain = land.terrainAt(x, y);
    if (terrain === UNSEEN || !land.bands?.isWay(terrain)) return;
    const look = land.scene.looks[terrain];
    if (!look.band?.line || !land.isMarked(x, y)) canvas.put(x, y, this.groundOf(look, x, y));
  }

  /** Whether a place past the end of the bridge is on the way that comes up to that. */
  private isBefore(at: number, off: number): boolean {
    const { middle, ends } = this.stretch;
    return Math.abs(off) <= JOINED - 1 && ends[at < middle ? 0 : 1] === 'shore';
  }

  private isWater(x: number, y: number): boolean {
    return this.land.showsWater(x, y);
  }

  /** The light of what is in one of the two colours that shine. */
  private shineOf(color: Rgb | null): Light | null {
    const { shines, lamp } = this.look;
    return color && (color === shines || color === lamp) ? { color, strength: 1 } : null;
  }

  /** The light of the lamps on the way at a place; none where the bridge has none, or shines by itself. */
  private lampLight(at: number): Light | null {
    const { lamp, shines, size, isGrand } = this.look;
    if (!lamp || shines || size !== 'large') return null;
    // From too far away to tell its lamps apart it shines evenly.
    const near = isGrand ? Math.max(0, 1 - this.offLamps(at) / LAMPLIGHT.reach) : 0.5;
    return { color: lamp, strength: LAMPLIGHT.least + LAMPLIGHT.more * near };
  }

  /** The light of a lamp at a place that a pixel of the water in front of it gives back under a shadow that hides `share`, less wide the further down its streak, which goes from 0 to 1. */
  private streakAt(x: number, y: number, at: number, down: number, share: number): Light | null {
    const { unit, look: { lamp }, stretch: { lean } } = this;
    // With too few pixels there is no room for one.
    if (unit < 1 || y % 3 === 0 || !this.lampLight(at) || this.offLamps(at) >= LAMPLIGHT.wide * (1.2 - down) * lean || !this.isWater(x, y)) return null;
    // A light counts by how much what it is on hides, which here is only a little.
    return { color: lamp!, strength: LAMPLIGHT.streak / share };
  }

  private offLamps(at: number): number {
    return this.lamps.reduce((least, lamp) => Math.min(least, Math.abs(at - lamp)), Infinity);
  }

  private deckOf(at: number, x: number, y: number): Rgb {
    const { rule, side, look: { planks, body } } = this;
    const wood = planks ?? (rule.isPlanked ? body : null);
    if (!wood) return this.groundOf(this.tile, x, y);
    const plank = Math.floor(at / PLANK.every);
    if (side < CELL_SIDE) return plank % 2 === 0 ? wood : mixed(wood, BLACK, 0.14);
    return at - plank * PLANK.every < PLANK.gap ? mixed(wood, BLACK, 0.25) : mixed(wood, LIT, 0.1 + hash(plank, 0, SALT) * 0.16);
  }

  private groundOf(look: TileLook, x: number, y: number): Rgb {
    const scale = CELL_SIDE / this.side;
    return look.ground(Math.floor((x + 0.5) * scale), Math.floor((y + 0.5) * scale), 0);
  }

  /** What the bridge is furnished with goes into `standing`. */
  private siteOn({ solids, drawn }: Standing): Site {
    const { look, stretch, stretch: { line, deckAt }, side, widens, land: { part, scene: { marked } } } = this;
    const parts = partsOf(look, side, widens);
    const stand = (foot: number, draw: (canvas: BridgeCanvas) => void) => drawn.set(foot, [...drawn.get(foot) ?? [], draw]);
    return {
      stretch, look, parts, half: HALF[look.size],
      facingAt: at => line.facingAt(at),
      isStraightAt: at => line.isStraight(at, HOUSE_HALF),
      isKeptClear: at => marked.has(cellIn(part, line.at(at))),
      put: (picture, at, off, up = deckAt(at)) => {
        if (picture === parts.lamp) this.lamps.push(at);
        const [x, y] = this.pixelOf(at, off);
        const high = this.overLand(at, up);
        stand(y, canvas => stamp(canvas, picture, x, y - high));
      },
      build: solid => solids.push(solid),
      line: (from, to, color, share) => {
        for (const [foot, pixels] of this.rowsOf(from, to)) stand(foot, canvas => pixels.forEach(([x, y]) => canvas.put(x, y, color, share, this.shineOf(color))));
      },
    };
  }

  /** The pixels of a line in the air, by the rows of the ground under it. */
  private rowsOf(from: Spot, to: Spot): ReadonlyMap<number, readonly Point[]> {
    const [[startX, startY], [endX, endY]] = [this.pixelOf(from[0], from[1]), this.pixelOf(to[0], to[1])];
    const [startUp, endUp] = [from, to].map(([at, , up]) => this.overLand(at, up));
    const steps = Math.max(1, Math.abs(endX - startX), Math.abs(endY - endUp - startY + startUp));
    const rows = new Map<number, Point[]>();
    for (let step = 0; step <= steps; step++) {
      const t = step / steps;
      const foot = Math.round(startY + (endY - startY) * t);
      const row = rows.get(foot) ?? [];
      row.push([Math.round(startX + (endX - startX) * t), Math.round(startY - startUp + (endY - endUp - startY + startUp) * t)]);
      rows.set(foot, row);
    }
    return rows;
  }

  /** What the ground under something that is built lies in, in pixels. */
  private boxOf({ from, to, half, middle = 0 }: Solid): { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number } {
    const [x, y] = this.pixelOf((from + to) / 2, middle);
    const room = Math.ceil(Math.hypot((to - from) / 2 * this.side / CELL_SIDE, half * this.unit)) + 2;
    return { left: x - room, top: y - room, right: x + room + 1, bottom: y + room + 1 };
  }

  /** What stands on a pixel of the ground under something that is built: its top, and its side as far as that shows over what is south of it. */
  private solid(canvas: BridgeCanvas, solid: Solid, x: number, y: number): void {
    const { print: { ats, offs } } = this;
    const { from: start, to: end, half, middle = 0, low, high, top, face } = solid;
    const under = (row: number) => {
      const i = this.indexAt(x, row);
      return i >= 0 && ats[i] >= start - HAIR && ats[i] < end - HAIR && Math.abs(offs[i] - middle) <= half ? i : -1;
    };
    const [own, south] = [under(y), under(y + 1)];
    if (own < 0) return;
    const [at, off, place] = [ats[own], offs[own], (start + end) / 2];
    const up = this.overLand(place, high(at, off));
    const color = top(at, off);
    for (let z = Math.min(up, this.overLand(place, south < 0 ? low : high(ats[south], offs[south]))); z < up; z++) {
      const side = south < 0 ? face(at, off, (z + 0.5) / this.unit + this.stretch.sunkAt(place)) : color;
      canvas.put(x, y - z, side, 1, this.shineOf(side));
    }
    canvas.put(x, y - up, color);
  }
}

/** Puts a picture with the middle of its foot at a pixel. */
function stamp(canvas: BridgeCanvas, { pixels: { width, height, data }, rim, lit }: Drawn, x: number, y: number): void {
  const [left, top] = [x - Math.floor(width / 2), y - height + 1 + Math.round(rim)];
  const colorAt = (from: Uint8ClampedArray, i: number): Rgb => [from[i * 4], from[i * 4 + 1], from[i * 4 + 2]];
  for (let i = 0; i < width * height; i++) {
    if (data[i * 4 + 3] === 0) continue;
    const light = lit && lit.data[i * 4 + 3] > 0 ? { color: colorAt(lit.data, i), strength: lit.data[i * 4 + 3] / 255 } : null;
    canvas.put(left + i % width, top + Math.floor(i / width), colorAt(data, i), data[i * 4 + 3] / 255, light);
  }
}
