import { afterEach, describe, expect, it, vi } from 'vitest';
import { ROOM_KINDS } from '../room-kinds.js';
import { STYLE_IDS } from '../styles.js';
import type { Pixels } from '../tile-pixels.js';
import { drawFloor, type FloorPicture } from './draw-floor.js';
import { housePlan } from './house.js';
import type { HousePlan, PlannedRoom } from './house-plan.js';
import { PICTURES } from './piece-pictures.js';
import { LOOKS, PIECES, isPieceName } from './pieces.js';
import { RoomCanvas, lit } from './room-canvas.js';
import { ROOM_LOOKS } from './room-looks.js';
import { JOKES } from './wall-jokes.js';

const INN = housePlan({ rooms: [{ id: 'hall', kind: 'hall' }, { id: 'kitchen', kind: 'kitchen' }, { id: 'store', kind: 'storage' }, { id: 'room', kind: 'bedroom', floor: 1 }, { id: 'cellar', kind: 'storage', floor: -1 }] });
const roomOf = (plan: HousePlan, id: string) => plan.floors.flatMap(({ rooms }) => rooms).find(room => room.id === id)!;

/** The points of a plan at which two pictures of it differ. */
function differences({ pixels: a, west, north }: FloorPicture, { pixels: b }: FloorPicture): readonly { readonly x: number; readonly y: number }[] {
  return Array.from({ length: a.width * a.height }, (_, i) => i).filter(i => [0, 1, 2, 3].some(k => a.data[i * 4 + k] !== b.data[i * 4 + k])).map(i => ({ x: west + i % a.width, y: north + Math.floor(i / a.width) }));
}
const isIn = ({ x, y, width, height }: PlannedRoom) => (point: { readonly x: number; readonly y: number }) => point.x >= x && point.y >= y && point.x < x + width && point.y < y + height;
const brightness = ({ data }: Pixels) => data.reduce((sum, value, i) => (i % 4 === 3 ? sum : sum + value), 0) / (data.length * 0.75);

describe('drawFloor', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each(STYLE_IDS)('draws rooms of every kind in the %s style, without a hole', style => {
    const plan = housePlan({ rooms: ROOM_KINDS.map(kind => ({ id: kind, kind })), style });
    const { pixels, lights, west, north } = drawFloor(plan, 0);
    expect(pixels.data.every((value, i) => i % 4 !== 3 || value === 255)).toBe(true);
    for (const { x, y, width, height } of plan.floors[0].rooms) expect(x > west && y > north && x + width < west + pixels.width && y + height < north + pixels.height).toBe(true);
    expect(drawFloor(JSON.parse(JSON.stringify(plan)) as HousePlan, 0)).toEqual({ pixels, lights, west, north });
  });

  it('marks only the room that is meant', () => {
    const plain = drawFloor(INN, 0);
    const kitchen = roomOf(INN, 'kitchen');
    for (const marks of [{ here: 'kitchen' }, { hidden: ['kitchen'] }, { chosen: 'kitchen' }]) {
      const changed = differences(drawFloor(INN, 0, marks), plain);
      expect(changed.length).toBeGreaterThan(200);
      expect(changed.every(isIn(kitchen))).toBe(true);
    }
    const dark = drawFloor(INN, 0, { hidden: ['kitchen', 'store'] });
    for (const { x, y, width, height } of [kitchen, roomOf(INN, 'store')]) {
      for (let row = y; row < y + height; row++) {
        const from = ((row - dark.north) * dark.pixels.width + x - dark.west) * 4;
        expect(dark.pixels.data.subarray(from, from + width * 4).every((value, i) => value === (i % 4 === 3 ? 255 : 0))).toBe(true);
      }
    }
    expect(differences(drawFloor(INN, 0, { here: 'room', hidden: ['cellar', 'nowhere'], chosen: 'nowhere' }), plain)).toEqual([]);
  });

  it('draws nothing of what stands in a hidden room, which can be higher than its wall', () => {
    const drawn = vi.spyOn(PICTURES, 'wardrobe');
    const plan = housePlan({ rooms: [{ id: 'hall', kind: 'hall', things: [{ what: 'wardrobe' }] }, { id: 'kitchen', kind: 'kitchen', things: [{ what: 'wardrobe' }] }] });
    const timesWith = (hidden: readonly string[]) => (drawn.mockClear(), drawFloor(plan, 0, { hidden }), drawn.mock.calls.length);
    expect([timesWith([]), timesWith(['kitchen']), timesWith(['kitchen', 'hall'])]).toEqual([2, 1, 0]);
  });

  it('shows a room that is both picked and the one somebody is in with both frames', () => {
    const [here, both] = [drawFloor(INN, 0, { here: 'hall' }), drawFloor(INN, 0, { here: 'hall', chosen: 'hall' })];
    const { x, y } = roomOf(INN, 'hall');
    const changed = differences(both, here);
    expect(changed).toContainEqual({ x: x + 2, y: y + 2 });
    expect(changed).not.toContainEqual({ x, y });
  });

  it('has earth around a cellar', () => {
    expect(brightness(drawFloor(INN, -1).pixels)).toBeLessThan(brightness(drawFloor(INN, 1).pixels));
  });

  it('leaves out things that it does not know', () => {
    const bare = (things: unknown) => ({ ...INN, floors: INN.floors.map(floor => ({ ...floor, rooms: floor.rooms.map(room => ({ ...room, things })) })) }) as HousePlan;
    expect(drawFloor(bare([{ name: 'time machine', x: 20, y: 60, look: 0 }]), 0)).toEqual(drawFloor(bare([]), 0));
  });

  it.each(STYLE_IDS)('hides each joke of the %s style now and then', style => {
    const jokes = JOKES[style].map(joke => vi.spyOn(joke, 'draw'));
    expect(jokes.length).toBeGreaterThanOrEqual(3);
    let seed = 0;
    while (jokes.some(({ mock }) => mock.calls.length === 0) && seed < 200) drawFloor(housePlan({ rooms: [{ id: 'hall', kind: 'hall' }], style, seed: seed++ }), 0);
    expect(jokes.filter(({ mock }) => mock.calls.length === 0)).toEqual([]);
    const told = jokes.reduce((sum, { mock }) => sum + mock.calls.length, 0);
    expect(told / seed).toBeGreaterThan(0.2);
    expect(told / seed).toBeLessThan(0.7);
  });

  it('tells no joke twice on a floor', () => {
    const jokes = JOKES.space.map(joke => vi.spyOn(joke, 'draw'));
    const rooms = Array.from({ length: 14 }, (_, i) => ({ id: `${i}`, kind: i % 2 ? 'hall' as const : 'bedroom' as const }));
    for (let seed = 0; seed < 4; seed++) {
      drawFloor(housePlan({ rooms, style: 'space', seed }), 0);
      for (const joke of jokes) expect(joke.mock.calls.length).toBeLessThan(2);
      expect(jokes.some(({ mock }) => mock.calls.length > 0)).toBe(true);
      for (const joke of jokes) joke.mockClear();
    }
  });

  it('keeps the joke of each room while the house grows', () => {
    const jokes = JOKES.medieval.map((joke, i) => ({ i, spy: vi.spyOn(joke, 'draw') }));
    const rooms = ['hall', 'bar', 'kitchen', 'bathroom', 'study', 'library', 'bedroom', 'storage', 'office'].map(kind => ({ id: kind, kind: kind as 'hall' }));
    /** Which joke hangs in which room. */
    const toldIn = (plan: HousePlan) => {
      for (const { spy } of jokes) spy.mockClear();
      drawFloor(plan, 0);
      return new Map(jokes.flatMap(({ i, spy }) => spy.mock.calls.map(([, x, y]) => [plan.floors[0].rooms.find(room => room.y === y && x >= room.x && x < room.x + room.width)!.id, i] as const)));
    };
    let [stayed, lost] = [0, 0];
    for (let seed = 0; seed < 12; seed++) {
      let plan = housePlan({ rooms: rooms.slice(0, 2), seed });
      let told = toldIn(plan);
      for (let count = 3; count <= rooms.length; count++) {
        plan = housePlan({ rooms: rooms.slice(0, count), before: plan });
        const now = toldIn(plan);
        for (const [id, joke] of told) {
          // A new door can take the place of one.
          if (!now.has(id)) lost++;
          else expect(now.get(id)).toBe(joke);
          stayed++;
        }
        told = now;
      }
    }
    expect(stayed).toBeGreaterThan(50);
    expect(lost / stayed).toBeLessThan(0.1);
  });

  it('shows the same once the corridor and the stairwell have names', () => {
    const rooms = ['hall', 'bar', 'kitchen', 'study', 'library', 'storage', 'office'].map(kind => ({ id: kind, kind: kind as 'hall' }));
    for (let seed = 0; seed < 8; seed++) {
      const all = [...rooms, { id: 'loft', kind: 'bedroom' as const, floor: 1 }];
      const plan = housePlan({ rooms: all, seed });
      const unnamed = plan.floors[0].rooms.filter(({ id }) => id === null).map(({ kind }) => kind);
      expect(new Set(unnamed)).toEqual(new Set(['corridor', 'stairs']));
      const named = housePlan({ rooms: [...all, { id: 'long', kind: 'corridor' }, { id: 'steps', kind: 'stairs' }], before: plan });
      expect(named.floors[0].rooms.map(({ id }) => id)).toEqual(expect.arrayContaining(['long', 'steps']));
      expect(differences(drawFloor(named, 0), drawFloor(plan, 0))).toEqual([]);
    }
  });

  it('leaves the jokes out of the rooms that are to have none, and the others as they are', () => {
    const jokes = JOKES.medieval.map(joke => vi.spyOn(joke, 'draw'));
    const shown = () => jokes.reduce((sum, { mock }) => sum + mock.calls.length, 0);
    const rooms = ['hall', 'bar', 'kitchen', 'bathroom', 'study', 'library', 'storage'].map(kind => ({ id: kind, kind: kind as 'hall' }));
    let tried = 0;
    for (let seed = 0; tried < 5; seed++) {
      const plan = housePlan({ rooms, seed });
      const all = drawFloor(plan, 0);
      const count = shown();
      const bare = differences(drawFloor(plan, 0, { noJokes: true }), all);
      expect(shown()).toBe(count);
      for (const joke of jokes) joke.mockClear();
      const room = plan.floors[0].rooms.find(({ id, ...at }) => id !== null && bare.some(isIn({ id, ...at })));
      if (count < 2 || !room) continue;
      tried++;
      const changed = differences(drawFloor(plan, 0, { noJokes: [room.id!] }), all);
      expect(changed.length).toBeGreaterThan(0);
      // A lamp that hangs in its place shines past the walls.
      expect(changed.every(isIn({ ...room, x: room.x - 20, y: room.y - 20, width: room.width + 40, height: room.height + 40 }))).toBe(true);
      for (const joke of jokes) joke.mockClear();
    }
  });

  it('has what shines beside the picture, none in a hidden room nor behind what stands before it', () => {
    const { pixels, lights, west, north } = drawFloor(INN, 0);
    expect([lights.width, lights.height]).toEqual([pixels.width, pixels.height]);
    const hall = roomOf(INN, 'hall');
    const light = ({ lights: { data } }: FloorPicture) => data.reduce((sum, value, i) => (i % 4 === 3 && isIn(hall)({ x: west + (i >> 2) % pixels.width, y: north + Math.floor((i >> 2) / pixels.width) }) ? sum + value : sum), 0);
    const plain = light(drawFloor(INN, 0));
    expect(plain).toBeGreaterThan(255 * 50);
    expect(light(drawFloor(INN, 0, { hidden: ['hall'] }))).toBe(0);
    const canvas = new RoomCanvas(0, 0, 3, 1, [0, 0, 0]);
    canvas.rect(0, 0, 3, 1, lit('#ff8040'));
    canvas.dot(1, 0, '#000000');
    canvas.dot(2, 0, '#000000', 0.5);
    expect([...canvas.lights.data].filter((_, i) => i % 4 === 3)).toEqual([255, 0, 128]);
    expect([...canvas.lights.data.subarray(0, 3)]).toEqual([255, 128, 64]);
  });

  it('says which floors there are', () => {
    expect(() => drawFloor(INN, 2)).toThrow('2: The house has no such floor; there are -1, 0, 1.');
  });
});

it('draws every joke on the stretch of wall that it takes, but for its light', () => {
  for (const style of STYLE_IDS) {
    const { paint } = ROOM_LOOKS[style];
    for (const { width, draw } of JOKES[style]) {
      const canvas = new RoomCanvas(0, 0, 80, 60, [0, 0, 0]);
      vi.spyOn(canvas, 'glow').mockReturnValue(undefined);
      draw(canvas, 20, 10, paint);
      const at = Array.from({ length: 80 * 60 }, (_, i) => i).filter(i => canvas.pixels.data[i * 4 + 3] > 0);
      expect(Math.min(...at.map(i => i % 80))).toBeGreaterThanOrEqual(20);
      expect(Math.max(...at.map(i => i % 80))).toBeLessThan(20 + width);
      expect(Math.min(...at) / 80).toBeGreaterThanOrEqual(10);
      expect(Math.max(...at) / 80).toBeLessThan(10 + 22);
    }
  }
});

it('draws each piece in every look, not past its foot, and most in several', () => {
  const { paint } = ROOM_LOOKS.modern;
  let varied = 0;
  for (const name of Object.keys(PIECES).filter(isPieceName)) {
    const [wide, deep, above] = PIECES[name];
    const seen = new Set(Array.from({ length: LOOKS }, (_, look) => {
      const canvas = new RoomCanvas(0, 0, wide + 40, deep + above + 40, [0, 0, 0]);
      vi.spyOn(canvas, 'glow').mockReturnValue(undefined);
      vi.spyOn(canvas, 'shade').mockReturnValue(undefined);
      PICTURES[name](canvas, 20, deep + above + 20, paint, look);
      const at = Array.from({ length: (wide + 40) * (deep + above + 40) }, (_, i) => i).filter(i => canvas.pixels.data[i * 4 + 3] > 0);
      expect(at.length, `${name} ${look}`).toBeGreaterThan(20);
      expect(Math.max(...at.map(i => Math.floor(i / (wide + 40)))), `the foot of ${name} ${look}`).toBeLessThan(deep + above + 20 + 6);
      return String(canvas.pixels.data);
    }));
    if (seen.size > 1) varied++;
  }
  expect(varied).toBeGreaterThan(Object.keys(PIECES).length / 2);
});

it('has a picture of every piece', () => {
  expect(Object.keys(PICTURES).filter(isPieceName).sort()).toEqual(Object.keys(PIECES).sort());
});
