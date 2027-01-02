import type { MapPoint } from '../hex-layout.js';
import type { TileParamValues } from '../tile-terms.js';
import type { Climate } from './biomes.js';
import { assertClimate } from './settings.js';

/** The eight ways, each by how far it goes eastward and southward. */
export const DIRECTIONS = {
  north: [0, -1], northeast: [1, -1], east: [1, 0], southeast: [1, 1], south: [0, 1], southwest: [-1, 1], west: [-1, 0], northwest: [-1, -1],
} as const satisfies Readonly<Record<string, readonly [x: number, y: number]>>;
export type Direction = keyof typeof DIRECTIONS;

/** What joins the places: nothing, tracks, tracks that are paved near a `city`, or roads all over. */
export const WAYS = ['none', 'tracks', 'paved_near_cities', 'paved'] as const;
export type Ways = typeof WAYS[number];

/** What a place is: a large town, an ordinary one, a few houses among fields, one large building, a large house to live in, a way through mountains, a bridge over a river with a road over it, or a spot with nothing built, which no road goes to. */
export const WORLD_PLACE_KINDS = ['city', 'town', 'village', 'castle', 'manor', 'pass', 'bridge', 'spot'] as const;
export type WorldPlaceKind = typeof WORLD_PLACE_KINDS[number];

/**
 * What can lie between the places of a world. The last three are for a town or for less, where people made all of the land: streets of houses, yards and gardens
 * around buildings, or halls and corridors with nothing outside. No water, wood or hill is there but those of the world.
 */
export const BETWEENS = ['farmland', 'wilderness', 'streets', 'yards', 'halls'] as const;
export type Between = typeof BETWEENS[number];

/** What the land of a part of the world can be like, each from 0 to 1. */
export const NATURES = ['height', 'moisture', 'temperature'] as const;

/** A part of the world with a nature of its own, which fades into what is around it. What is left out is as it comes. Where people made all of the land, one with a `height` alone is built over as all else. */
export interface WorldGround extends Partial<Readonly<Record<typeof NATURES[number], number>>> {
  /** Its middle, and how far it goes from there. */
  readonly at: MapPoint;
  readonly radius: number;
  /**
   * How far what it is like goes, where that is not `radius`, which then says no more than where it is land whatever the sea does. It goes around the places at
   * `past`, which are not in it, but for one right at its middle, and ends where it meets another ground, about halfway between the two middles. An island takes none.
   */
  readonly cover?: { readonly radius: number; readonly past: readonly MapPoint[] };
  /** How much of it is farmland, from 0 to 1. */
  readonly fields?: number;
  /** The sea is all around it, on whatever side that is, but where other land keeps the sea of the edge of the map from it. */
  readonly island?: boolean;
}

export interface WorldPlace {
  readonly name: string;
  readonly at: MapPoint;
  readonly kind: WorldPlaceKind;
  /** A `city` has a wall with gates around it. */
  readonly walled?: boolean;
  /** The sea comes up to it. */
  readonly bySea?: boolean;
  /** A lake comes up to it: the nearest of the world, or a small one of its own where none is near. */
  readonly byLake?: boolean;
  /** It is out on the water, as a ship is: on the sea with `bySea`, which comes in over the nearest edge where no side has it, for the places by the sea as well, and on a lake or a river near it without. It stays on land where there is no water. */
  readonly afloat?: boolean;
  /** How large a `bridge` is. Without it one of a track is `small`, and one of a road `normal`. */
  readonly size?: TileParamValues['size'];
}

export interface WorldLake {
  readonly name: string;
  readonly at: MapPoint;
  readonly radius: number;
}

/** A river that rises near the first of its points and goes by the others in their order. */
export interface WorldRiver {
  readonly name: string;
  readonly through: readonly MapPoint[];
  /** Where it ends: in the sea or over the edge of the map. In what is nearest without it, a lake and another river too. */
  readonly into?: 'sea' | 'edge';
}

/**
 * What is known of a world; all that it leaves open is made up. Its points and lengths are in any one unit, such as kilometres, `x` eastward
 * and `y` southward from wherever suits.
 */
export interface World {
  readonly places: readonly WorldPlace[];
  readonly grounds?: readonly WorldGround[];
  readonly lakes?: readonly WorldLake[];
  readonly rivers?: readonly WorldRiver[];
  /** The sides the sea is on; none without it. */
  readonly sea?: readonly Direction[];
  /** `tracks` without it. */
  readonly ways?: Ways;
  /** What lies between its places. With `farmland`, and without it, there are villages that it does not name. */
  readonly between?: Between;
  /** What the land is like where no ground says so; `CLIMATES.temperate` without it. */
  readonly climate?: Climate;
  /** How far the map goes at least from west to east, and from north to south; as far as all that is in it without them. */
  readonly width?: number;
  readonly height?: number;
}

/** What a map shows of a world, from edge to edge, in the unit of that. */
export interface WorldFrame {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** Throws where `world` makes no sense, saying what is wrong. */
export function assertWorld({ places, grounds = [], lakes = [], rivers = [], sea = [], ways = 'tracks', between = 'farmland', climate, width = 0, height = 0 }: World): void {
  const assert = (is: boolean, path: string, value: unknown, takes: string) => {
    if (!is) throw new Error(`\`${path}\` is ${typeof value === 'number' ? String(value) : JSON.stringify(value)}; it takes ${takes}.`);
  };
  const assertOneOf = (all: readonly string[], path: string, value: string) => assert(all.includes(value), path, value, `one of ${all.join(', ')}`);
  const assertPoint = (path: string, at: MapPoint) => assert(Number.isFinite(at.x) && Number.isFinite(at.y), path, at, 'two numbers, `x` and `y`');
  const assertRound = (path: string, { at, radius }: { readonly at: MapPoint; readonly radius: number }) => {
    assertPoint(`${path}.at`, at);
    assert(radius > 0 && radius < Infinity, `${path}.radius`, radius, 'a number over 0');
  };
  assert(places.length > 0, 'places', places, 'at least one');
  places.forEach(({ at, kind }, i) => {
    assertPoint(`places[${i}].at`, at);
    assertOneOf(WORLD_PLACE_KINDS, `places[${i}].kind`, kind);
  });
  grounds.forEach((ground, i) => {
    assertRound(`grounds[${i}]`, ground);
    const { cover } = ground;
    if (cover) {
      assert(!ground.island, `grounds[${i}].cover`, cover, 'none where it is an island');
      assert(cover.radius > 0 && cover.radius < Infinity, `grounds[${i}].cover.radius`, cover.radius, 'a number over 0');
      assert(Array.isArray(cover.past), `grounds[${i}].cover.past`, cover.past, 'a list of points');
      cover.past.forEach((at, k) => assertPoint(`grounds[${i}].cover.past[${k}]`, at));
    }
    for (const key of [...NATURES, 'fields' as const]) {
      const value = ground[key];
      if (value !== undefined) assert(value >= 0 && value <= 1, `grounds[${i}].${key}`, value, 'a number from 0 to 1');
    }
  });
  lakes.forEach((lake, i) => assertRound(`lakes[${i}]`, lake));
  rivers.forEach(({ through }, i) => {
    assert(through.length > 0, `rivers[${i}].through`, through, 'at least one point');
    through.forEach((at, k) => assertPoint(`rivers[${i}].through[${k}]`, at));
  });
  sea.forEach((side, i) => assertOneOf(Object.keys(DIRECTIONS), `sea[${i}]`, side));
  assertOneOf(WAYS, 'ways', ways);
  assertOneOf(BETWEENS, 'between', between);
  if (climate) assertClimate(climate, 'climate.');
  for (const [name, value] of Object.entries({ width, height })) assert(value >= 0 && value < Infinity, name, value, 'a number');
}
