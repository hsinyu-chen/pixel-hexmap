import { eachOnce, headingOf, isKeyOf, isOneOf, listOf, textOf } from './answer-values.js';
import { isQuarterKind, type QuarterKind } from './quarter-kinds.js';
import { DIRECTIONS, type Direction } from './random/world.js';
import { isRecord } from './tile-values.js';
import { CROSSINGS, GROUND_SIZES, KIND_SOURCES, MOST_IN_TOWN, OUTS, REST_KINDS, TOWN_COVERS } from './town-prompts.js';
import { LENGTHS, WATERS } from './world-prompts.js';
import { distanceSaid, isDistance } from './world-said.js';

const SIDES = Object.keys(DIRECTIONS) as readonly Direction[];
const METRES = 1000;

/** What a setting says of the way to something in a town from something else there. */
export interface ToldWay {
  /** The name of the other thing, or of the town for the middle of it. */
  readonly from: string;
  /** Null where the setting does not say. */
  readonly direction: Direction | null;
  /** How many metres it is; null where the setting does not say. */
  readonly metres: number | null;
  /** How many minutes it is on foot; null where the setting does not say it in minutes. */
  readonly minutes: number | null;
  /** The words of the setting that say so; empty for what it does not say, which a model can have a value for all the same. */
  readonly words: { readonly direction: string; readonly distance: string };
}

/** What a setting says of something in a town. */
export interface ToldTownThing {
  readonly name: string;
  readonly about: string;
  /** The side of the town that it is on, `here` for the very middle, and how far out; null where the setting does not say. */
  readonly side: Direction | 'here' | null;
  readonly out: keyof typeof OUTS | null;
  /** The words of the setting that say so; empty where it has none, which a model can have a value for all the same. */
  readonly words: string;
  readonly by: typeof WATERS[number];
  readonly near: readonly ToldWay[];
}
export interface ToldQuarter extends ToldTownThing {
  /** What sort of quarter it is, by its name and what is around it where the setting does not say. */
  readonly kind: QuarterKind;
  /** `setting` where that says what is there, and `guess` where it does not, and the model picked the likeliest. */
  readonly kindFrom: typeof KIND_SOURCES[number];
}
export interface ToldSite extends ToldTownThing {
  /** The name of the one of the quarters that it is in. */
  readonly in: string | null;
  readonly large: boolean;
  /** Which way over water it is itself; null for one that is none. A bridge need not be among the `bridges` of the town, which are as many as the setting says. */
  readonly crossing: Exclude<keyof typeof CROSSINGS, 'none'> | null;
}
export interface ToldGround extends ToldTownThing {
  readonly cover: keyof typeof TOWN_COVERS;
  readonly size: keyof typeof GROUND_SIZES;
}

/** What a setting says of what is in a town. No two things have one name. */
export interface ToldTown {
  /** What the houses are like that are in none of the quarters; null where the setting does not say. */
  readonly rest: typeof REST_KINDS[number] | null;
  /** How many bridges the setting says there are, whether or not it counts those among the `sites`, and its words for that; null where it does not say. */
  readonly bridges: { readonly count: number; readonly words: string } | null;
  readonly quarters: readonly ToldQuarter[];
  readonly sites: readonly ToldSite[];
  readonly grounds: readonly ToldGround[];
}

/** What the `answer` of a model to `townPrompt` says of the town `name`: null where it has none of the lists. What is wrong with one thing is left out, or is what is usual. */
export function townFromAnswer(answer: unknown, name: string): ToldTown | null {
  if (!isRecord(answer) || ![answer['quarters'], answer['sites'], answer['grounds']].some(Array.isArray)) return null;
  const taken = new Set(['', name.trim()]);
  const own = (list: unknown, most: number) => eachOnce(list, most).filter(thing => {
    const its = textOf(thing['name']);
    return !taken.has(its) && !!taken.add(its);
  });
  const [quarters, sites, grounds] = [own(answer['quarters'], MOST_IN_TOWN.quarters), own(answer['sites'], MOST_IN_TOWN.sites), own(answer['grounds'], MOST_IN_TOWN.grounds)];
  const inTown = new Set(quarters.map(quarter => textOf(quarter['name'])));

  const thingOf = (thing: Record<string, unknown>): ToldTownThing => ({
    name: textOf(thing['name']),
    about: textOf(thing['about']),
    side: isOneOf([...SIDES, 'here' as const])(thing['side']) ? thing['side'] : null,
    out: isKeyOf(OUTS, thing['out']) ? thing['out'] : null,
    words: headingOf(thing['place']),
    by: isOneOf(WATERS)(thing['by']) ? thing['by'] : 'none',
    near: listOf(thing['near'], MOST_IN_TOWN.near).filter(({ from }) => taken.has(textOf(from)) && textOf(from) !== '' && textOf(from) !== textOf(thing['name'])).map(wayOf).filter(({ direction, metres }) => direction !== null || metres !== null),
  });
  const [bridges, said] = [answer['bridges'], textOf(answer['bridges_said']).replace(/^unsaid$/i, '')];
  const crossingOf = (crossing: unknown) => (isKeyOf(CROSSINGS, crossing) && crossing !== 'none' ? crossing : null);
  return {
    rest: isOneOf(REST_KINDS)(answer['rest']) ? answer['rest'] : null,
    bridges: said !== '' && Number.isInteger(bridges) && (bridges as number) >= 0 && (bridges as number) <= MOST_IN_TOWN.bridges ? { count: bridges as number, words: said } : null,
    quarters: quarters.map(({ kind, kind_from: from, ...quarter }) => ({ ...thingOf(quarter), ...(isQuarterKind(kind) ? { kind, kindFrom: from === 'setting' ? from : 'guess' } : { kind: 'ordinary', kindFrom: 'guess' }) })),
    sites: sites.map(site => ({ ...thingOf(site), in: inTown.has(textOf(site['in'])) ? textOf(site['in']) : null, large: site['large'] === true, crossing: crossingOf(site['crossing']) })),
    grounds: grounds.map(ground => ({ ...thingOf(ground), cover: isKeyOf(TOWN_COVERS, ground['cover']) ? ground['cover'] : 'grass', size: isKeyOf(GROUND_SIZES, ground['size']) ? ground['size'] : 'medium' })),
  };
}

function wayOf({ from, heading, direction, said, unit, distance }: Record<string, unknown>): ToldWay {
  const words = headingOf(said);
  const far = isDistance(distance) && distance > 0 && isKeyOf(LENGTHS, unit) ? { number: distanceSaid(distance, unit, words), unit } : null;
  const metres = far && far.number * LENGTHS[far.unit] * METRES;
  return {
    from: textOf(from),
    direction: isOneOf(SIDES)(direction) ? direction : null,
    metres: isDistance(metres) ? metres : null,
    minutes: isDistance(metres) && far?.unit === 'minutes_on_foot' ? far.number : null,
    words: { direction: headingOf(heading), distance: words },
  };
}
