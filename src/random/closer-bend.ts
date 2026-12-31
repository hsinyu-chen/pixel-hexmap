import { farFrom, type MapPoint } from '../hex-layout.js';
import { Chance } from './chance.js';
import type { CloserBend } from './closer-job.js';
import { moved, movedBack, type Slide } from './closer-slide.js';
import type { Gathering } from './closer-towns.js';

/** How much room `centerAt` has before the first cell, on any map. */
const PAD = 0.25;
/** How far things are off a straight copy of the first map, how wide the largest bends are, in cells of it, and how rough they are: from 0.5 on more and more of the land would fold over the finer the closer map is. */
const [OFF, ACROSS, ROUGH] = [0.22, 2.2, 0.45];
/** How many kilometres of a settlement each of its cells on the first map stands for, where that has it larger than it is and nobody says how large it is. */
export const TOWN_CELL = 1;
/** No point is farther off a straight copy than this, in cells of the first map. */
export const MOST_OFF = OFF / (1 - ROUGH);

/** Where on a straight copy of a map, `finer` times as fine, what is `at` on it is, eastward or southward, and the other way. */
export const finerBy = (finer: number, at: number): number => (at - PAD) * finer + PAD;
export const coarserBy = (finer: number, at: number): number => (at - PAD) / finer + PAD;

/** Where points of a map are on the closer one, and the other way: what `closer`, `farther` and `straight` of `closerWorld` do, from its `bend` alone. */
export function closerBend(data: CloserBend): { closer(point: MapPoint): MapPoint; farther(point: MapPoint): MapPoint; straight(point: MapPoint): MapPoint } {
  const { bend } = bendOf(data);
  return { closer: point => bend.closer(point), farther: point => bend.spread(bend.straightened(point)), straight: point => bend.straightened(point) };
}

export function bendOf({ by, seed, gatherings, slides, corner }: CloserBend): { readonly bend: Bend; readonly chance: Chance } {
  const chance = new Chance(seed, corner);
  return { bend: new Bend(gatherings, slides, by, chance), chance };
}

/**
 * Between a map and the closer one: a map has its settlements larger than they are, so on the closer one they are gathered around their middle, with the land
 * around them spread out to where they were, and those by the water are moved to it; and nothing on it is as straight as a copy would be.
 */
export class Bend {
  private readonly east: (at: MapPoint) => number;
  private readonly south: (at: MapPoint) => number;

  constructor(private readonly gatherings: readonly Gathering[], private readonly slides: readonly Slide[], private readonly finer: number, chance: Chance) {
    this.east = chance.hills(finer * ACROSS, ROUGH);
    this.south = chance.hills(finer * ACROSS, ROUGH);
  }

  /** Where a point of the first map is on the closer one. */
  closer(at: MapPoint): MapPoint {
    return this.crooked(this.gathered(at));
  }

  /** The point of the closer map that {@link straightened} takes to `at`. */
  crooked(at: MapPoint): MapPoint {
    const straight = { x: finerBy(this.finer, at.x), y: finerBy(this.finer, at.y) };
    let here = straight;
    for (let i = 0; i < 24; i++) {
      const off = this.off(here);
      const next = { x: (here.x + straight.x - off.x) / 2, y: (here.y + straight.y - off.y) / 2 };
      const far = farFrom(here, next);
      here = next;
      if (far < 0.02) break;
    }
    return here;
  }

  /** A point of the closer map in cells of the first, as if settlements were in their real size there. */
  straightened(at: MapPoint): MapPoint {
    const { x, y } = this.off(at);
    return { x: coarserBy(this.finer, at.x + x), y: coarserBy(this.finer, at.y + y) };
  }

  /** From where the map has something to where it is with settlements in their real size. */
  gathered(at: MapPoint): MapPoint {
    return this.slides.reduce(moved, this.around(at, (far, { inner, outer, scale }) => (far < inner ? far * scale : inner * scale + (far - inner) * (outer - inner * scale) / (outer - inner))));
  }

  /** The other way than {@link gathered}. */
  spread(at: MapPoint): MapPoint {
    return this.around(this.slides.reduceRight(movedBack, at), (far, { inner, outer, scale }) => (far < inner * scale ? far / scale : inner + (far - inner * scale) * (outer - inner) / (outer - inner * scale)));
  }

  /** How large a settlement with its middle there on the first map is beside what that has it as. */
  scaleAt({ x, y }: MapPoint): number {
    return this.gatherings.find(({ middle, inner }) => farFrom(middle, { x, y }) < inner)?.scale ?? 1;
  }

  private off(at: MapPoint): MapPoint {
    return { x: this.east(at) * OFF * this.finer, y: this.south(at) * OFF * this.finer };
  }

  private around(at: MapPoint, to: (far: number, gathering: Gathering) => number): MapPoint {
    for (const gathering of this.gatherings) {
      const { middle, outer, scale } = gathering;
      if (scale === 1) continue;
      if (Math.abs(at.x - middle.x) >= outer || Math.abs(at.y - middle.y) >= outer) continue;
      const far = farFrom(at, middle);
      if (far >= outer || far === 0) continue;
      const share = to(far, gathering) / far;
      return { x: middle.x + (at.x - middle.x) * share, y: middle.y + (at.y - middle.y) * share };
    }
    return at;
  }
}
