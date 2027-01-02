import type { COVERS, LENGTHS, SIZES } from '../world-prompts.js';
import type { Direction } from './world.js';

/** What a thing of a world is. Two of them can have the same name, such as a lake and the river that comes out of it. */
export type ThingKind = 'place' | 'land' | 'lake' | 'river';

/** `code`, and what it is told of: `name` is a name of the scope for `worldFromAnswer` and of the world for `worldMap`, and never another; `of` is what it was taken for, which a model can have otherwise than the scope. */
interface Told<Code extends string, Kind extends ThingKind> {
  readonly code: Code;
  readonly of: Kind;
  readonly name: string;
}
type Solid = Exclude<ThingKind, 'river'>;

/** One thing that is not on a map as it was written, as data: `sentenceOf` says it in English. `from`, `other` and `stop` are names as `name` is; all else is a number or one of a few fixed words. */
export type MapProblem =
  /** Nothing says where it is, so it is not on the map. */
  | Told<'unplaced', Solid>
  /** Nothing says where it flows, so it is not on the map. */
  | Told<'unrouted', 'river'>
  /** It was to go by `stop`, which is not on the map; without `stop` that has no name of the scope. */
  | Told<'unknown-stop', 'river'> & { readonly stop?: string }
  /** `distance` in `unit` from `from` would be far off the map, and the number is taken in the unit of the scope, `taken`. */
  | Told<'misread', Solid> & { readonly from: string; readonly distance: number; readonly unit: keyof typeof LENGTHS; readonly taken: 'km' | 'm' }
  /** How large it is cannot be read, and is taken for `taken`. */
  | Told<'unknown-size', 'land'> & { readonly taken: keyof typeof SIZES }
  /** What covers it is not for a map with that between its places, as `coversOf` has it, or is no cover, and is taken for `taken`. */
  | Told<'unfit-cover', 'land'> & { readonly taken: keyof typeof COVERS }
  /** It cannot be both where it is said to be from `from` and from `other`; it is placed by `from`. */
  | Told<'contradiction', Solid> & { readonly from: string; readonly other: string }
  /** It is an island, and there is no water between it and the land `from` where the setting has it. */
  | Told<'no-strait', 'land'> & { readonly from: string }
  /** It is not on the map, but `distance` to the `direction` of `from`, the first place: so many `times` as far as the map goes. */
  | Told<'too-far', Solid> & { readonly times: number; readonly from: string; readonly direction: Direction; readonly distance: number }
  /** Nothing says where it is from anything else on the map; it is on it all the same. */
  | Told<'unconnected', Solid>
  /** It is so many `units` of the world from where it was to be: there is water, or another place, all around there, or for what is `afloat` no water. */
  | Told<'moved', 'place'> & { readonly units: number }
  /** It is outside of the `frame` that was given: a place is at the edge of the map then, a lake is not on it, and a river goes along the edge. */
  | Told<'off-map', 'place' | 'lake' | 'river'>
  /** Its point was known, or all is counted from it, and it is not where the setting has it from `from`. */
  | Told<'not-as-said', Solid> & { readonly from: string }
  /** It is a bridge, and no river near is between two banks: it is on the map as a spot. */
  | Told<'no-river', 'place'>
  /** It was to be by the sea. */
  | Told<'not-by-sea', 'place'>
  /** It is not on the map, as the sea is there. */
  | Told<'under-sea', 'lake'>
  /** It does not go by all that it was to. */
  | Told<'off-course', 'river'>
  /** It does not come to what it was to end in: without `into`, to any other water. */
  | Told<'no-mouth', 'river'> & { readonly into?: 'sea' | 'edge' };

/** A problem of a map in an English sentence, with the names in it. */
export function sentenceOf(problem: MapProblem): string {
  const { name } = problem;
  switch (problem.code) {
    case 'unplaced': return `Nothing says where ${name} is, so it is not on the map.`;
    case 'unrouted': return `Nothing says where ${name} flows, so it is not on the map.`;
    case 'unknown-stop': return `${name} goes by ${problem.stop === undefined ? 'something that' : `${problem.stop}, which`} is not on the map.`;
    case 'misread': return `${name} would be far off the map at ${problem.distance} ${problem.unit.replaceAll('_', ' ')} from ${problem.from}, so that is taken for ${problem.distance} ${problem.taken}.`;
    case 'unknown-size': return `How large ${name} is cannot be read, so it is taken for ${problem.taken}.`;
    case 'unfit-cover': return `What covers ${name} does not go with this map, so it is taken for ${problem.taken}.`;
    case 'contradiction': return `${name} cannot be both where it is said to be from ${problem.from} and from ${problem.other}; it is placed by ${problem.from}.`;
    case 'no-strait': return `There is no room for water between ${name}, which is an island, and ${problem.from}.`;
    case 'too-far': return `${name} is about ${Math.round(problem.distance)} from ${problem.from}, to the ${problem.direction}: too far away to be on the map.`;
    case 'unconnected': return `Nothing says where ${name} is from anything else on the map.`;
    case 'moved': return `${name} is ${Math.round(problem.units)} from where it was to be, as it could not be put there.`;
    case 'off-map': return `${name} is outside of the map.`;
    case 'not-as-said': return `${name} is not where it is said to be from ${problem.from}.`;
    case 'no-river': return `${name} is a bridge, and no river near it can have one.`;
    case 'not-by-sea': return `${name} is not by the sea.`;
    case 'under-sea': return `${name} is not on the map: the sea is there.`;
    case 'off-course': return `${name} does not go by all that it was to: other water is in its way.`;
    case 'no-mouth': return `${name} does not come to ${problem.into === 'sea' ? 'the sea' : problem.into === 'edge' ? 'the edge of the map' : 'any other water'}.`;
  }
}
