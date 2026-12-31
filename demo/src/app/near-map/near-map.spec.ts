import { fartherSource, type CellSource, type MapPart } from 'pixel-hexmap';
import { closerCells, closerTown, closerWorld } from 'pixel-hexmap/random';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { eventually } from '../testing/eventually';
import { NearMap, type Sight } from './near-map';
import { MakerHere, SMALL_COUNTRY } from './near-page';
import type { NearQuestion } from './near-work';

const { settings } = SMALL_COUNTRY.near;
const SIDE = 256;

describe('NearMap', () => {
  let closing = new AbortController();
  afterEach(() => {
    closing.abort();
    closing = new AbortController();
    vi.restoreAllMocks();
  });

  const open = async (count = 1, prepare: (maker: MakerHere, i: number) => void = () => undefined) => {
    const makers: MakerHere[] = [];
    const map = await NearMap.open({ settings }, () => {
      const maker = new MakerHere();
      prepare(maker, makers.push(maker) - 1);
      return maker;
    }, count, closing.signal);
    return { map, makers };
  };
  const partsOf = ({ cols, rows }: CellSource): MapPart[] => {
    const starts = (end: number) => Array.from({ length: Math.ceil(end / SIDE) }, (_, i) => i * SIDE);
    return starts(rows).flatMap(north => starts(cols).map(west => ({ west, north, cols: Math.min(SIDE, cols - west), rows: Math.min(SIDE, rows - north) })));
  };
  const all = ({ levels: [{ cols, rows }] }: NearMap, pixels: number): Sight => ({ west: 0, north: 0, east: cols, south: rows, pixels });
  const isMade = (map: NearMap) => !map.lacks(all(map, 2));
  const questions = (makers: readonly MakerHere[], kind: NearQuestion['kind']) => makers.flatMap(({ asked }) => asked.filter(question => question.kind === kind));
  /** The looks that a part has, cell by cell. */
  const looksOn = async ({ looks, cellsIn }: CellSource, part: MapPart) => Array.from(await cellsIn(part), look => JSON.stringify(looks[look]));

  it('comes to have every level as the package makes it, and lets its workers go then', async () => {
    const { map, makers } = await open(2);
    await eventually(() => expect(makers.every(({ isEnded }) => isEnded)).toBe(true));
    const world = closerWorld(settings);
    // A look that the world has more than once is one from farther away.
    const names = world.looks.map(look => JSON.stringify(look));
    const near: CellSource = { cols: world.cols, rows: world.rows, looks: world.looks, cellsIn: part => Promise.resolve(Array.from(closerCells(world.job(part)).cells, look => names.indexOf(names[look]))) };
    const middle = fartherSource(near, 5);
    for (const [level, expected] of [near, middle, fartherSource(middle, 3)].entries()) {
      expect(map.levels[level]).toMatchObject({ cols: expected.cols, rows: expected.rows });
      for (const part of partsOf(expected)) expect(await looksOn(map.levels[level], part)).toEqual(await looksOn(expected, part));
    }
    const { quarters, buildings } = closerTown(world.townJob(0));
    expect(map.things()).toEqual([{ quarters: quarters.map(one => one && one.at), grounds: [], buildings: buildings.map(one => one && one.at) }]);
    expect([isMade(map), questions(makers, 'cells').length]).toEqual([true, partsOf(near).length]);
  });

  it('makes what is asked for first, and then what is nearest to the middle of the window', async () => {
    const { map, makers } = await open();
    const [cols, rows] = [map.levels[0].cols, map.levels[0].rows];
    const parts = partsOf(map.levels[0]);
    map.look({ x: cols, y: rows });
    const asked = map.levels[0].cellsIn(parts[0]);
    await asked;
    await eventually(() => expect(isMade(map)).toBe(true));
    const order = questions(makers, 'cells').map(question => 'part' in question && question.part);
    expect([order[0], order[1]]).toEqual([parts[0], parts[3]]);
  });

  it('shows from farther away at once what the first map has there, and says when it is less rough', async () => {
    const { map } = await open();
    const better = vi.fn();
    const stop = map.onBetter(better);
    const [, middle, farthest] = map.levels;
    const rough = await Promise.all([middle, farthest].map(level => looksOn(level, partsOf(level)[0])));
    expect(map.lacks(all(map, 2 / 15))).toBe(true);
    for (const cells of rough) expect(new Set(cells)).toEqual(new Set(['"sea"', '"beach"', '"grass"', '"forest"', '"city"']));
    await eventually(() => expect(isMade(map) && !map.lacks(all(map, 2 / 15))).toBe(true));
    expect(better).toHaveBeenCalled();
    expect(await looksOn(farthest, partsOf(farthest)[0])).not.toEqual(rough[1]);
    stop();
  });

  it('has another worker do what one that stops was at', async () => {
    const error = vi.spyOn(console, 'error').mockReturnValue();
    const { map, makers } = await open(2, (maker, i) => {
      if (i === 0) maker.fateOf = ({ kind }) => (kind === 'cells' ? 'loss' : 'answer');
    });
    await eventually(() => expect(isMade(map)).toBe(true));
    expect([makers[0].isEnded, error.mock.calls.length]).toEqual([true, 1]);
    expect(await map.levels[0].cellsIn(partsOf(map.levels[0])[3])).toHaveLength((map.levels[0].cols - SIDE) * (map.levels[0].rows - SIDE));
  });

  it('has the last part made by another worker too, that had nothing to do any more', async () => {
    vi.spyOn(console, 'error').mockReturnValue();
    const isLast = (question: NearQuestion) => question.kind === 'cells' && question.part.west === SIDE && question.part.north === SIDE;
    const { map, makers } = await open(2, maker => maker.fateOf = question => (isLast(question) ? 'nothing' : 'answer'));
    map.look({ x: 0, y: 0 });
    await eventually(() => expect([makers.filter(({ isBusy }) => isBusy).length, questions(makers, 'cells').length]).toEqual([1, 4]));
    const [lost, other] = makers[0].isBusy ? makers : [makers[1], makers[0]];
    other.fateOf = () => 'answer';
    lost.lose();
    await eventually(() => expect([isMade(map), other.isEnded]).toEqual([true, true]));
  });

  it('gives an error for what is asked once no worker is left, and still shows from far away what it had', async () => {
    vi.spyOn(console, 'error').mockReturnValue();
    const { map } = await open(1, maker => maker.fateOf = ({ kind }) => (kind === 'cells' ? 'loss' : 'answer'));
    await expect(map.levels[0].cellsIn(partsOf(map.levels[0])[0])).rejects.toThrow('out of memory');
    await expect(map.levels[0].cellsIn(partsOf(map.levels[0])[1])).rejects.toThrow('out of memory');
    expect(isMade(map)).toBe(true);
    expect(await map.levels[2].cellsIn(partsOf(map.levels[2])[0])).toHaveLength(map.levels[2].cols * map.levels[2].rows);
  });

  it('begins as long as one worker can, and not where none does or nobody waits any more', async () => {
    const { map } = await open(2, (maker, i) => {
      if (i === 0) maker.fateOf = () => 'loss';
    });
    await eventually(() => expect(isMade(map)).toBe(true));
    await expect(open(2, maker => maker.fateOf = () => 'loss')).rejects.toThrow();
    const makers: MakerHere[] = [];
    const start = (maker: MakerHere) => makers.push(maker);
    const opening = open(1, start);
    closing.abort(new Error('another map'));
    await expect(opening).rejects.toThrow('another map');
    expect(makers.map(({ isEnded }) => isEnded)).toEqual([true]);
    await expect(open(1, start)).rejects.toThrow('another map');
    expect(makers).toHaveLength(1);
  });
});
