import type { MapPoint } from '../hex-layout.js';
import { farFrom } from './grid.js';

/** Land that is moved in one direction with a settlement on it, so that this is at the water: what is in front is pushed together, what is behind is drawn out, and to the sides it is less and less. Lengths are in cells of the first map. */
export interface Slide {
  /** The middle of the settlement before, and the direction: a length of 1. */
  readonly middle: MapPoint;
  readonly toward: MapPoint;
  /** How far it is moved. */
  readonly by: number;
  /** How far the settlement goes from its middle to the front, the back and the sides. */
  readonly front: number;
  readonly back: number;
  readonly side: number;
  /** From how far on nothing is moved. */
  readonly frontEnd: number;
  readonly backEnd: number;
  readonly sideEnd: number;
}

/** Where a point is that a slide moves. */
export function moved(at: MapPoint, slide: Slide): MapPoint {
  return along(at, slide, (far, by, { front, back, frontEnd, backEnd }) => {
    if (far > front) return far + by * (frontEnd - far) / (frontEnd - front);
    return far < -back ? far + by * (far + backEnd) / (backEnd - back) : far + by;
  });
}

/** The other way than {@link moved}. */
export function movedBack(at: MapPoint, slide: Slide): MapPoint {
  return along(at, slide, (far, by, { front, back, frontEnd, backEnd }) => {
    if (far > front + by) return frontEnd - (frontEnd - far) * (frontEnd - front) / (frontEnd - front - by);
    return far < by - back ? (far + backEnd) * (backEnd - back) / (backEnd - back + by) - backEnd : far - by;
  });
}

/** How far from its middle a slide is felt at most. */
export function reachOf({ frontEnd, backEnd, sideEnd }: Slide): number {
  return farFrom({ x: 0, y: 0 }, { x: Math.max(frontEnd, backEnd), y: sideEnd });
}

function along(at: MapPoint, slide: Slide, to: (far: number, by: number, slide: Slide) => number): MapPoint {
  const { middle, toward, side, sideEnd } = slide;
  const [dx, dy] = [at.x - middle.x, at.y - middle.y];
  const far = dx * toward.x + dy * toward.y;
  const off = Math.abs(dx * toward.y - dy * toward.x);
  if (off >= sideEnd || far <= -slide.backEnd || far >= slide.frontEnd) return at;
  const share = to(far, off <= side ? slide.by : slide.by * (sideEnd - off) / (sideEnd - side), slide) - far;
  return { x: at.x + toward.x * share, y: at.y + toward.y * share };
}
