import { describe, expect, it } from 'vitest';
import { BridgeRoom } from './bridge-room.js';
import { besideIn, centerIn, type MapPoint } from './hex-layout.js';
import { scenesOf, type HexScene } from './hex-scene.js';
import { bridgeInMountains } from './testing/bridge-maps.js';
import { Land } from './tile-land.js';
import type { Grown } from './tile-relief.js';

const sceneOf = (...of: Parameters<typeof bridgeInMountains>): HexScene => scenesOf(bridgeInMountains(...of))(24);

/** Places on the bridges of a scene and on the ways right before them. */
function placesOf(scene: HexScene): MapPoint[] {
  return scene.bridges.flatMap(({ cell, ways }) => ways.flatMap(({ side, cells }) => {
    const [from, to] = [cell, besideIn(scene, cell)[side]].map(at => centerIn(scene, at));
    return (cells === 0 ? [0, 0.25, 0.5, 0.65, 0.8] : [0, 0.25, 0.5]).map(share => ({ x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share }));
  }));
}

/** Whether the slopes of something that grows are before a place. */
const hides = ({ x, foot, height, prop }: Grown, place: MapPoint) => {
  const up = (foot - place.y) * 24;
  return up > 0 && up < height && Math.abs(x - place.x) * 24 < (height - up) * prop.width / prop.height / 2;
};

describe('the mountains around a bridge', () => {
  const cases = (['r', 's', 'm'] as const).flatMap(way => [1, 2, 3].flatMap(wide => [true, false].map(isAcross => ({ way, wide, isAcross }))));

  it.each(cases)('hide neither that nor the way right before it, and none stands on it: %o', ({ way, wide, isAcross }) => {
    for (const off of [-3, -2, -1, 0, 1, 2, 3]) {
      const scene = sceneOf(way, wide, isAcross, { kind: 'bridge', size: off % 2 ? 'large' : 'small' }, { off });
      const { relief } = new Land(scene);
      const grown = [...scene.terrain.keys()].flatMap(cell => relief!.standingOn(cell));
      const places = placesOf(scene);
      expect(grown.length).toBeGreaterThan(100);
      expect(grown.filter(one => places.some(place => hides(one, place)))).toEqual([]);
      expect(grown.filter(({ x, foot }) => places.some(place => Math.abs(place.x - x) < 0.15 && Math.abs(place.y - foot) < 0.15))).toEqual([]);
    }
  });
});

describe('BridgeRoom', () => {
  const scene = sceneOf('r', 1, true, 'bridge');
  const [{ cell }] = scene.bridges;
  const { x, y } = centerIn(scene, cell);
  const room = BridgeRoom.of(scene)!;

  it('is none without a bridge', () => {
    expect(BridgeRoom.of(scenesOf({ cols: 1, rows: 1, cells: [0], looks: ['mountain'] })(24))).toBeNull();
  });

  it('leaves none on the bridge and on the ends of the ways to it, and all beside them', () => {
    expect([0, 0.5, 0.9, -0.9].map(off => room.highestAt({ x: x + off, y }, 0.4, 96) <= 0)).toEqual([true, true, true, true]);
    expect([{ x: x + 2, y }, { x: x - 2, y }, { x, y: y - 0.6 }].map(at => room.highestAt(at, 0.4, 24))).toEqual([24, 24, 24]);
  });

  it('leaves the less height the nearer something stands before it, and all of it behind and far beside it', () => {
    const highs = [0.5, 1, 1.5, 2].map(down => room.highestAt({ x, y: y + down }, 0.4, 96));
    expect(highs).toEqual([...highs].sort((a, b) => a - b));
    expect(highs[0]).toBeLessThan(8);
    expect(highs[3] - highs[1]).toBeCloseTo(24, 9);
    expect([{ x, y: y - 0.6 }, { x: x + 5, y: y + 1 }].map(at => room.highestAt(at, 0.4, 96))).toEqual([96, 96]);
  });
});
