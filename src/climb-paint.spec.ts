import { describe, expect, it } from 'vitest';
import { canvasOn, type Canvas, type Rock } from './climb-canvas.js';
import { drawBed, drawWay, type Around, type Joined } from './climb-paint.js';
import { Cover, stripOf, type Strip } from './climb-strip.js';
import { boxAlong, type Stop } from './climb-ways.js';
import { lookOf, type TileLook } from './tile-look.js';
import { lightness, rgbOf, type Rgb } from './tile-pixels.js';

const SIDE = 24;
const colors = { color: '#808080', lit: '#c0c0c0', face: '#707070', dim: '#404040', line: '#202020' } as const;
const rock = Object.fromEntries(Object.entries(colors).map(([name, color]) => [name, rgbOf(color)])) as unknown as Rock;
const wayOf = (base: string) => lookOf({ height: 3, liquid: false, ground: { base, layers: [] }, strip: { width: 8 }, props: [] }, SIDE);
const RED = wayOf('#d01010');
/** All the pictures lie in this, in pixels. */
const BOX = { left: 0, top: 0, right: 5 * SIDE, bottom: 5 * SIDE };

/** A way three cells long from a point, in cells, to the east, with what `at` says of its stops by how far along they are, from 0 to 1. */
function strip(x: number, y: number, at: (share: number) => Partial<Stop> = () => ({}), isMarked = false): Strip {
  const stops = Array.from({ length: 73 }, (_, k): Stop => ({ x: x + k / 24, y, half: 0.2, weight: 1, order: 0, turn: 0, isShaded: false, along: k / 72, buried: 0, ...at(k / 72) }));
  return stripOf({ stops, box: boxAlong(stops), isMarked }, 'up', SIDE);
}
const ROAD = strip(1, 2.5);

interface Drawing {
  readonly own?: Strip;
  readonly look?: TileLook;
  readonly alike?: readonly Strip[];
  readonly unlike?: readonly Strip[];
  readonly joined?: Joined | null;
  readonly isWet?: Around['isWet'];
  readonly isOnFlatMark?: Around['isOnFlatMark'];
}

/** What is drawn of a way in {@link BOX}, with the bed under it on a picture of its own. */
function drawn({ own = ROAD, look = RED, alike = [], unlike = [], joined = null, isWet = () => false, isOnFlatMark = () => null }: Drawing = {}) {
  const [way, bed] = [canvasOn(BOX, SIDE), canvasOn(BOX, SIDE)];
  const cover = new Cover(BOX, [own]);
  const around: Around = { others: new Cover(BOX, [...alike, ...unlike]), alike: new Cover(BOX, alike), unlike: unlike.length > 0 ? new Cover(BOX, unlike) : null, isWet, isOnFlatMark };
  drawBed(bed, cover, around, 'up', rock);
  drawWay(way, cover, around, joined, look, rock, false);
  return { way, bed, cover };
}
const WIDTH = BOX.right - BOX.left;
const PIXELS = Array.from({ length: WIDTH * (BOX.bottom - BOX.top) }, (_, at) => at);
const columnOf = (at: number) => at % WIDTH;
const isSeen = ({ pixels: { data } }: Canvas, at: number) => data[at * 4 + 3] > 0;
const colorAt = ({ pixels: { data } }: Canvas, at: number) => [...data.subarray(at * 4, at * 4 + 3)] as unknown as Rgb;
/** The look of a wide red way with green markings: a broken line along its middle, or with straight edges an unbroken one between those of its lanes. */
const markedLook = (edge: 'normal' | 'straight') => lookOf({ height: 3, liquid: false, ground: { base: '#a01010', layers: [] }, strip: { width: 8, line: '#10e010' }, markings: 'drawn', edge, props: [] }, SIDE);
const isOnLine = (canvas: Canvas, at: number) => isSeen(canvas, at) && colorAt(canvas, at)[1] > 1.5 * colorAt(canvas, at)[0];
const isRed = (canvas: Canvas, at: number) => isSeen(canvas, at) && colorAt(canvas, at)[0] > 2 * colorAt(canvas, at)[1];

describe('a way on a mountain', () => {
  it('leaves the edges of the way on flat land to be seen where it comes in from there, and has nothing beside them', () => {
    const { way, bed, cover } = drawn({ own: strip(1, 2.5, share => ({ weight: share })) });
    const covered = PIXELS.filter(at => cover.isCovered(at));
    const [flat, steep] = [covered.filter(at => columnOf(at) < 2 * SIDE), covered.filter(at => columnOf(at) > 3.5 * SIDE)];
    expect(flat.filter(at => !isSeen(way, at)).length).toBeGreaterThan(flat.length / 4);
    expect(steep.filter(at => !isSeen(way, at))).toEqual([]);
    const beside = PIXELS.filter(at => !cover.isCovered(at) && (isSeen(way, at) || isSeen(bed, at))).map(columnOf);
    expect([Math.min(...beside) >= 2 * SIDE, beside.length > 200]).toEqual([true, true]);
  });

  it('ends under what has come down over it, little by little', () => {
    const { way, cover } = drawn({ own: strip(1, 2.5, share => ({ buried: Math.max(0, 1 - 2 * share) })) });
    const seenIn = (from: number, to: number) => {
      const there = PIXELS.filter(at => cover.isCovered(at) && columnOf(at) >= from * SIDE && columnOf(at) < to * SIDE);
      return there.filter(at => isRed(way, at)).length / there.length;
    };
    const [end, middle, rest] = [seenIn(1, 1.4), seenIn(1.6, 2.2), seenIn(3, 4)];
    expect([end, middle < rest, middle > end]).toEqual([0, true, true]);
  });

  it('has none of the rock and the earth along it on a water', () => {
    const isWet = (at: number) => at < 2.2 * SIDE * WIDTH || columnOf(at) > 3 * SIDE;
    const past = ({ way, bed, cover }: ReturnType<typeof drawn>) => PIXELS.filter(at => isWet(at) && !cover.isCovered(at) && (isSeen(way, at) || isSeen(bed, at)));
    expect(past(drawn()).length).toBeGreaterThan(200);
    expect(past(drawn({ isWet }))).toEqual([]);
  });

  it('goes over into one of another kind that it joins, and lays nothing on that', () => {
    const [aslant, other] = [strip(1.5, 2.4, share => ({ x: 1.5 + 2 * share, y: 2.4 + 2 * share })), wayOf('#1010d0')];
    const cover = new Cover(BOX, [ROAD]);
    const { way, cover: own } = drawn({ own: aslant, unlike: [ROAD], joined: { cover, look: other } });
    const blue = PIXELS.filter(at => isSeen(way, at) && colorAt(way, at)[2] > 2 * colorAt(way, at)[0]);
    const past = blue.map(at => Math.abs(cover.off[at]) - cover.edgeAt(at).half);
    expect([past.some(far => far > 0), Math.max(...past) <= 5]).toEqual([true, true]);
    expect(PIXELS.filter(at => cover.isCovered(at) && !own.isCovered(at) && isSeen(way, at))).toEqual([]);
    // No earth crosses the joint: a stone of the edge at most.
    const [r, g, b] = [0, 1, 2].map(k => (at: number) => colorAt(way, at)[k]);
    expect(PIXELS.filter(at => cover.isCovered(at) && own.isCovered(at) && isSeen(way, at) && Math.max(r(at), b(at)) < 1.5 * g(at)).length).toBeLessThan(5);
  });

  it('has the markings of its look along its middle through every bend, broken as on flat land, and none where they do not run', () => {
    const look = markedLook('normal');
    const bent = (isMarked: boolean) => strip(1, 2.5, share => ({ y: 2.5 + 0.4 * Math.sin(share * 6), along: share * 3 % 1 }), isMarked);
    const markedIn = (own: Strip) => {
      const { way, cover } = drawn({ own, look });
      return { cover, marked: PIXELS.filter(at => isOnLine(way, at)) };
    };
    const { cover, marked } = markedIn(bent(true));
    expect(marked.filter(at => Math.abs(cover.off[at]) > 1.6)).toEqual([]);
    const columns = new Set(marked.map(columnOf));
    const perCell = [1, 2, 3].map(cell => [...columns].filter(column => Math.floor(column / SIDE) === cell).length / SIDE);
    for (const share of perCell) expect([share > 0.4, share < 0.7]).toEqual([true, true]);
    expect(markedIn(bent(false)).marked).toEqual([]);
  });

  it('has the line between its lanes unbroken from one cell to the next, whichever of the two is drawn last', () => {
    const [west, east] = [0, 1.5].map(from => strip(0, 2.5, share => ({ x: 0.75 + from + 1.5 * share, half: 0.35 }), true));
    const [first, second] = [[west, east], [east, west]].map(([own, other]) => drawn({ own, alike: [other], look: markedLook('straight') }).way);
    for (const [under, over] of [[first, second], [second, first]]) {
      const columns = new Set(PIXELS.filter(at => Math.abs(Math.floor(at / WIDTH) + 0.5 - 2.5 * SIDE) < 1 && isOnLine(isSeen(over, at) ? over : under, at)).map(columnOf));
      expect(Array.from({ length: 2 * SIDE }, (_, i) => i + 1.25 * SIDE).filter(column => !columns.has(column))).toEqual([]);
    }
  });

  it('has the markings of the flat way in the next cell where its round end lies over that, and covers no less for them', () => {
    // Whichever of its ends its stops begin at.
    for (const [weightAt, past] of [[(share: number) => 1 - share, [4.05, 5]], [(share: number) => share, [0, 0.95]]] as const) {
      const isPast = (at: number) => columnOf(at) >= past[0] * SIDE && columnOf(at) < past[1] * SIDE;
      const seen = (isOnFlatMark: Around['isOnFlatMark']) => {
        const { way, cover } = drawn({ own: strip(1, 2.5, share => ({ half: 0.35, weight: weightAt(share) ** 0.5 }), true), look: markedLook('normal'), isOnFlatMark });
        const covered = PIXELS.filter(at => cover.isCovered(at) && isSeen(way, at));
        return { covered, marked: covered.filter(at => isOnLine(way, at)) };
      };
      const isOdd = (at: number) => at % 2 === 1;
      const [onFlat, onOther] = [seen(at => (isPast(at) ? isOdd(at) : null)), seen(() => null)];
      expect(onFlat.covered).toEqual(onOther.covered);
      expect(onFlat.marked.filter(isPast)).toEqual(onFlat.covered.filter(at => isPast(at) && isOdd(at)));
      expect(onFlat.marked.filter(isPast).length).toBeGreaterThan(10);
      expect(onFlat.marked.filter(at => !isPast(at))).toEqual(onOther.marked.filter(at => !isPast(at)));
    }
  });

  it('is lighter than its look says only where it is as dark as the shade over it, or of the colour of the rock', () => {
    const lightOf = (base: string) => {
      const { way, cover } = drawn({ look: wayOf(base) });
      const middle = PIXELS.filter(at => cover.isCovered(at) && Math.abs(cover.off[at]) < 1).map(at => lightness(colorAt(way, at)));
      return middle.reduce((sum, light) => sum + light, 0) / middle.length - lightness(rgbOf(base));
    };
    expect(lightOf('#303038')).toBeGreaterThan(25);
    expect(lightOf('#808080')).toBeGreaterThan(15);
    // As dark as the shade, but not as the line that parts it from that.
    expect(Math.abs(lightOf('#404058'))).toBeLessThan(lightOf('#303038'));
    for (const base of ['#d0d0d0', '#405078', '#a02020']) expect(Math.abs(lightOf(base)), base).toBeLessThan(8);
  });
});
