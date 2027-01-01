import { Chance } from '../random/chance.js';
import type { RoomKind } from '../room-kinds.js';
import type { WantedThing } from '../room-things.js';
import { Furnisher, isBeforeDoor, isStuck, type BareRoom, type Way } from './furnish.js';
import type { Family, Side, Spot } from './furnishings.js';
import { FACE, STEP, WALL, type PlannedRoom, type RoomThing } from './house-plan.js';
import { PIECES, isPieceName } from './pieces.js';
import { LARGER, SPACES, type Space } from './spaces.js';
import { waysTo } from './stairs.js';
import { groupOf, spotsOf } from './told-things.js';

/** What a room was told to have, with how many of it. */
export type Want = WantedThing & { readonly count: number };

/** Something that a room was told to have and that it has no room for, or that cannot be drawn. */
export interface MissingThing {
  readonly want: WantedThing;
  /** How many of it are not there, of a table each without its seats. */
  readonly count: number;
  /** How many seats are missing at those that are there. */
  readonly seats: number;
}

/** One of the things that were told, by its number among them all, with its seats. */
interface Group {
  readonly want: Want;
  readonly things: readonly RoomThing[];
}

/** In which order things are put in, by where they go best: what only has one place to go comes first. */
const ORDER: readonly Spot[] = ['gate', 'middle', 'end', 'wall', 'window', 'centre', 'free', 'corner'];
/** In how many steps it is tried how much larger than one of its kind a room is to be for its things. */
const TRIES = 8;
const SIDES: readonly Side[] = ['north', 'east', 'south', 'west'];

export function wantOf({ what, count = 1, seats, at }: WantedThing): Want {
  return { what, count, ...(seats && { seats: { what: seats.what, count: seats.count } }), ...(at && { at }) };
}

/** How many of the things that a room is told to have are put in, a table with its seats as one: more would take long, and hardly any room has place for them. */
const MOST = 200;

/** What is wanted of each group of things, by its number among them all. What cannot be drawn takes no place of the {@link MOST} from what can. */
function groupsOf(wants: readonly Want[], family: Family, kind: RoomKind): ReadonlyMap<number, Want> {
  const groups = new Map<number, Want>();
  let [first, left] = [0, MOST];
  for (const want of wants) {
    const isDrawn = groupOf(want, family, kind) !== null;
    const many = Math.min(want.count, isDrawn ? left : MOST);
    for (let i = 0; i < many; i++) groups.set(first + i, want);
    if (isDrawn) left -= many;
    first += want.count;
  }
  return groups;
}
const isLike = (a: Want, b: Want) => a.what === b.what && a.at === b.at && a.seats?.what === b.seats?.what && a.seats?.count === b.seats?.count;

/**
 * The things of a room that was told what it has. What stands there and still can stays, what is too much goes, and what is missing is put in, as near as it can to where one like it stood.
 * @param isStrict Stops at the first that has no room where it goes best, for a room that can still get larger.
 */
export function toldThings(room: BareRoom, family: Family, chance: Chance, wants: readonly Want[], before: { readonly things: readonly RoomThing[]; readonly wants?: readonly WantedThing[] } | null, isStrict = false): readonly RoomThing[] {
  const groups = groupsOf(wants, family, room.kind);
  const there = new Map([...groupsOf((before?.wants ?? []).map(wantOf), family, room.kind)].map(([of, want]): [number, Group] => [of, { want, things: before!.things.filter(thing => thing.of === of) }]).filter(([, { things }]) => things.length > 0));
  const was = new Map<number, Group>();
  for (const isFit of [isLike, (a: Want, b: Want) => a.what === b.what]) {
    for (const [of, want] of groups) {
      const found = was.has(of) ? undefined : [...there].find(([, group]) => isFit(group.want, want));
      if (!found) continue;
      was.set(of, found[1]);
      there.delete(found[0]);
    }
  }
  const canStay = (thing: RoomThing) => !isBeforeDoor(thing, room) && !isStuck(thing, room);
  const kept = new Map([...was].filter(([of, { want, things }]) => isLike(want, groups.get(of)!) && things.every(canStay)));
  const stays = [...kept].flatMap(([of, { things }]) => things.map(thing => ({ ...thing, of })));
  const furnisher = new Furnisher(room, family, chance, stays.filter(({ name }) => isPieceName(name)));

  const missing = [...groups].flatMap(([of, want]) => {
    const made = kept.has(of) ? null : groupOf(want, family, room.kind);
    if (!made) return [];
    const { best, other } = spotsOf(want);
    const [wide, deep, above] = PIECES[made.piece];
    return [{ want, of, ...made, spots: isStrict ? best : [...best, ...other], rank: above === 0 ? ORDER.length : ORDER.indexOf(best[0]), size: wide * deep }];
  });
  const full = new Set<Want>();
  for (const { want, of, piece, with: companions, spots } of missing.sort((a, b) => a.rank - b.rank || b.size - a.size || a.of - b.of)) {
    const { want: old, things: [first] = [] } = was.get(of) ?? {};
    // What was told to be elsewhere goes there, and what one drives before the gate, which may be a new one.
    const near = old && spotsOf(old).best[0] === spots[0] && spots[0] !== 'gate' ? first : undefined;
    if (full.has(want) || furnisher.put(piece, companions, spots, of, { near, look: first?.look })) continue;
    if (isStrict) break;
    full.add(want);
  }
  // Those from a later version are not drawn, and take no room from others.
  return [...furnisher.things, ...stays.filter(({ name }) => !isPieceName(name))];
}

/** What a room was told to have and does not show: what it has no room for, and what cannot be drawn. Empty for one that was told nothing. */
export function missingIn({ wants = [], things }: Pick<PlannedRoom, 'things' | 'wants'>): readonly MissingThing[] {
  /** How many pieces there are of each group, the first of which is what has the others as its seats. */
  const there = new Map<number, number>();
  for (const { name, of } of things) if (of !== undefined) there.set(of, isPieceName(name) && there.get(of) !== 0 ? (there.get(of) ?? 0) + 1 : there.get(of) ?? 0);
  let first = 0;
  return wants.flatMap(want => {
    const all = wantOf(want).count;
    const own = [...there].filter(([of, many]) => many > 0 && of >= first && of < first + all);
    first += all;
    const [count, seats] = [all - own.length, own.reduce((sum, [, many]) => sum + Math.max(0, (want.seats?.count ?? 0) - many + 1), 0)];
    return count + seats > 0 ? [{ want, count, seats }] : [];
  });
}

/** How large a room has to be for what it was told to have and for as many stairs as `flights`: as any of its kind, or larger where not all of it would stand in one. */
export function spaceFor(kind: RoomKind, wants: readonly Want[], family: Family, flights = 0): Pick<Space, 'across' | 'deep'> {
  const { across, deep } = SPACES[kind];
  const at = ([, usual, most]: Space['across'], step: number) => Math.round(usual + (most * LARGER - usual) * step / TRIES);
  const drawn = wants.filter(want => groupOf(want, family, kind));
  const isTooMuch = drawn.reduce((sum, want) => sum + want.count, 0) > MOST;
  const missingAt = (wide: number, far: number, isStrict = true) => {
    const [width, height] = [at(across, wide) * STEP - WALL, at(deep, far) * STEP - WALL];
    const middle = Math.round(width / 2) - 11;
    const stairs = Array.from({ length: flights }, (_, i) => waysTo({ x: 4 + i * 30, y: FACE + 1 }, { x: 0, y: 0 })).flat();
    // Where its doors will be is not known yet.
    const doors: readonly (readonly Way[])[] = [[{ x: middle, y: height - 13, w: 22, h: 13, out: 'south' as const }, { x: 0, y: FACE + 12, w: 13, h: 16 }], [{ x: middle, y: FACE, w: 22, h: 13 }, { x: width - 13, y: height - 30, w: 13, h: 16 }]];
    return doors.reduce((sum, ways, i) => {
      const things = toldThings({ kind, width, height, ways: [...ways, ...stairs], outer: SIDES }, family, new Chance(`${kind} ${wide} ${far} ${i}`), drawn, null, isStrict);
      return sum + missingIn({ wants: drawn, things }).reduce((all, { count, seats }) => all + count + seats, 0);
    }, 0);
  };
  const from = (lengths: Space['across'], step: number) => [at(lengths, step), at(lengths, step) + 1, Math.max(at(lengths, step) + 2, lengths[2])] as const;
  if (isTooMuch) return { across: from(across, TRIES), deep: from(deep, TRIES) };
  const both = leastOf(TRIES, step => missingAt(step, step) === 0);
  const isFull = both === TRIES;
  // What is not where it goes best in the largest either is no reason for a side to be longer, if it has room elsewhere: with a step to spare, as its doors can take some.
  const [misplaced, without] = isFull ? [missingAt(TRIES, TRIES), missingAt(TRIES, TRIES, false)] : [0, 0];
  const isAsGood = (wide: number, far: number) => missingAt(wide, far) <= misplaced && (!isFull || missingAt(wide, far, false) <= without);
  const far = Math.min(both, leastOf(both, step => isAsGood(both, step)) + Number(isFull));
  const wide = leastOf(both, step => isAsGood(step, far));
  return { across: from(across, wide), deep: from(deep, far) };
}

/** The first number from 0 to `most` that is enough, if more always is; `most` is not asked for. */
function leastOf(most: number, isEnough: (step: number) => boolean): number {
  let [low, high] = [0, most];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (isEnough(middle)) high = middle;
    else low = middle + 1;
  }
  return low;
}
