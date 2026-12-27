import { colIn, numberIn, rowIn, type MapPart } from './hex-layout.js';
import type { HexScene } from './hex-scene.js';
import { boxOfPart } from './tile-box.js';
import { hash, noise } from './tile-noise.js';
import type { TileParamValues } from './tile-recipe.js';
import { clamp, remembered } from './tile-values.js';

/** How a terrain spills over the land beside it. */
export interface SpillLook {
  /** How far where nothing stops it, in cells. */
  readonly reach: number;
  /** The part of that which it covers whole; how often what it covers past that comes and goes in a cell, and how sharply. */
  readonly whole: number;
  readonly often: number;
  readonly contrast: number;
  readonly fringe: TileParamValues['fringe'];
}

/** The furthest anything is spilled, in cells: past it the cells that are not beside the terrain would cut it off. */
const FURTHEST = 0.6;
/** What the middle of a way counts as that something is spilled over from its edges: past {@link FURTHEST}, so that it is never covered. */
const MIDDLE = 0.9;
/** How far off its middle a way stays clear at least, in pixels: enough for a line without gaps where it is hardly wider than that. */
const CLEAR = 0.75;
/** Further off than this from an edge no line along it shows, in cells. */
const PAST_EDGE = 0.3;
/** How near an edge, in cells, how it slopes is looked at, and the least slope that counts. */
const SLOPED = 0.12;
const LEAST_SLOPE = 0.1;
/** How far apart the lobes of a round or an angular fringe are, and how large a round one is, from the shallowest in what is spilled to the deepest, all in cells. */
const LOBE = { apart: 0.24, least: 0.105, most: 0.215 } as const;
/** How much deeper than where the edge would be the middle of a round lobe is at least, in cells. */
const SUNK = 0.06;
/** How far a lobe is off its even place, in steps. */
const JITTER = 0.4;
/** By how much what is spilled falls short of its reach at most, where it does, and how often that changes in a cell. */
const DRIFTS = { by: 0.3, often: 1.7 } as const;
const SALT = { bits: 204, drifts: 205, lobeX: 206, lobeY: 207 } as const;

/** The middle of a lobe, and how far that is outside of what is spilled. */
interface Lobe {
  readonly x: number;
  readonly y: number;
  readonly out: number;
}

/** What one terrain spills over the land beside it on the map of a scene. Lengths are in cells; `farAt` gives how far a point is from the terrain, less than 0 in it. */
export class Spill {
  private readonly lobes: (index: number) => Lobe;
  /** The columns and rows of the lobes that a point of the map can be near. */
  private readonly spread: MapPart;
  /** The lobes near the point last looked at, and the squares of how far off it they are. */
  private readonly near: Lobe[] = [];
  private readonly squares = new Float64Array(9);
  private readonly step: number;

  constructor(private readonly look: SpillLook, scene: HexScene, private readonly farAt: (x: number, y: number) => number) {
    this.step = 1 / scene.side;
    const { left, top, right, bottom } = boxOfPart(scene);
    const [west, north, east, south] = [left, top, right, bottom].map(at => Math.floor(at / LOBE.apart));
    const spread = this.spread = { cols: east - west + 4, rows: south - north + 4, west: west - 2, north: north - 2 };
    this.lobes = remembered(index => {
      const [i, j] = [colIn(spread, index), rowIn(spread, index)];
      const place = (at: number, salt: number) => (at + 0.5 + (hash(i, j, salt) - 0.5) * JITTER) * LOBE.apart;
      const [x, y] = [place(i + (j & 1) / 2, SALT.lobeX), place(j, SALT.lobeY)];
      return { x, y, out: this.outOf(x, y, farAt(x, y), hash(i, j, SALT.bits)) + (look.fringe === 'round' ? SUNK : 0) };
    });
  }

  /** How far a point is outside of what is spilled, less than 0 on it; `far` is how far it is from the terrain. */
  outAt(x: number, y: number, far: number): number {
    const { fringe, reach } = this.look;
    if (fringe === 'natural') return this.outOfNatural(x, y, far);
    if (far > Math.min(reach, FURTHEST) + LOBE.apart + PAST_EDGE || far < -LOBE.apart - PAST_EDGE) return this.outOf(x, y, far);
    this.findNear(x, y);
    return Math.max(far - FURTHEST, fringe === 'round' ? this.outOfRound(far) : this.outOfAngular());
  }

  /** How far a point is outside of what is spilled over the edge of a way, `half` as wide as that is; `deep` is how far it is from the edge towards the middle, less than 0 beside the way. */
  outOnWay(x: number, y: number, deep: number, half: number): number {
    const scale = half / MIDDLE;
    return Math.max(this.outOf(x, y, deep / scale) * scale, CLEAR * this.step - (half - deep));
  }

  /** How far a point is outside of what is spilled; `chance` is what goes for how much there is around it, from 0 to 1. */
  private outOf(x: number, y: number, far: number, chance?: number): number {
    const { reach, whole, often, contrast } = this.look;
    if (far < -PAST_EDGE) return far;
    const most = Math.min(reach, FURTHEST);
    if (far > most + PAST_EDGE) return far - most;
    const bits = clamp(((chance ?? noise(x * often, y * often, SALT.bits)) - 0.5) * contrast + 0.5, 0, 1);
    return far - Math.min(FURTHEST, reach * (whole + (1 - whole) * bits * (1 - DRIFTS.by * noise(x * DRIFTS.often, y * DRIFTS.often, SALT.drifts))));
  }

  /** As it comes. Where it hardly slopes a point is further from the edge than it is deep or high, or the lines along that would run into blots. */
  private outOfNatural(x: number, y: number, far: number): number {
    const out = this.outOf(x, y, far);
    if (Math.abs(out) > SLOPED) return out;
    const { step } = this;
    const across = this.outOf(x + step, y, this.farAt(x + step, y)) - out;
    const down = this.outOf(x, y + step, this.farAt(x, y + step)) - out;
    return out / clamp(Math.sqrt(across * across + down * down) / step, LEAST_SLOPE, 1);
  }

  private findNear(x: number, y: number): void {
    let at = 0;
    for (let j = Math.floor(y / LOBE.apart) - 1, last = j + 2; j <= last; j++) {
      for (let i = Math.floor(x / LOBE.apart - (j & 1) / 2) - 1, end = i + 2; i <= end; i++) {
        const lobe = this.lobes(numberIn(this.spread, i, j));
        this.near[at] = lobe;
        this.squares[at++] = (x - lobe.x) ** 2 + (y - lobe.y) ** 2;
      }
    }
  }

  /** Each lobe a disc, the larger the deeper its middle is in what is spilled. */
  private outOfRound(far: number): number {
    let out = far;
    for (let i = 0; i < this.near.length; i++) {
      const deep = -this.near[i].out;
      if (deep > 0) out = Math.min(out, Math.sqrt(this.squares[i]) - Math.min(LOBE.most, LOBE.least + deep));
    }
    return out;
  }

  /** Each lobe all that is nearer to its middle than to the others: the edge runs halfway between one that is spilled and one that is not. */
  private outOfAngular(): number {
    const { near, squares } = this;
    let first = 0;
    for (let i = 1; i < near.length; i++) if (squares[i] < squares[first]) first = i;
    const nearest = near[first];
    let edge = Infinity;
    for (let i = 0; i < near.length; i++) {
      const lobe = near[i];
      if (lobe.out < 0 === nearest.out < 0) continue;
      edge = Math.min(edge, (squares[i] - squares[first]) / (2 * Math.sqrt((lobe.x - nearest.x) ** 2 + (lobe.y - nearest.y) ** 2)));
    }
    return nearest.out < 0 ? -edge : edge;
  }
}
