import type { MapPart, MapPoint } from '../hex-layout.js';
import type { TerrainLook } from '../looks.js';
import type { Spot } from './closer-drawn.js';

/** What of a town has places that a painting can say. */
const THINGS = ['quarters', 'grounds', 'buildings', 'spots', 'crossings'] as const;
export type Things = typeof THINGS[number];
type Places = Readonly<Partial<Record<Things, readonly (Spot | null)[]>>>;

/**
 * Cells of the map from close up that somebody painted by hand, over a town and what is around it. Columns and rows count from column `Math.round(middle.x)` and row `2 * Math.round(middle.y / 2)`, with the `middle` that
 * the world has of the town: the cell in the middle of it or one beside that, always in an even row, so that the rows of a painting stand as they were painted wherever the town is.
 */
export interface TownPainting {
  /** The column and the row of the first letter; the row is even. */
  readonly west: number;
  readonly north: number;
  /** The look that each letter stands for. */
  readonly looks: Readonly<Record<string, TerrainLook>>;
  /** A letter for each cell; a dot leaves what is there, and so does what is past the end of a row. */
  readonly rows: readonly string[];
  /** The column and the row of things of the town that are on it, each list in the order of the settings; null for one that is not there any more. One past the end of a list is where it would be without the painting. */
  readonly places?: Places;
}

/** A {@link TownPainting} by the columns and rows of the closer map, with the numbers of its looks. */
export interface PlacedPainting {
  readonly west: number;
  readonly north: number;
  readonly looks: Readonly<Record<string, number>>;
  readonly rows: readonly string[];
  readonly places: Places;
}

/** What of a painting is on a part: from a column of a row of the closer map on a letter for each cell, a dot for one that is left as it is, and the numbers of the looks that these stand for. */
export interface JobPainting {
  readonly looks: Readonly<Record<string, number>>;
  readonly rows: readonly (readonly [row: number, west: number, letters: string])[];
}

/** Throws for a painting with a mistake, on a town with `things`. */
export function assertPainting({ west, north, looks, rows, places = {} }: TownPainting, things: Readonly<Partial<Record<Things, readonly unknown[]>>>): void {
  if (!Number.isInteger(west)) throw new Error(`\`west\` is ${String(west)}; it takes a whole number.`);
  if (north % 2 !== 0) throw new Error(`\`north\` is ${String(north)}; it takes an even number.`);
  for (const letter of Object.keys(looks)) if (letter.length !== 1 || letter === '.') throw new Error(`\`looks\` has the key ${JSON.stringify(letter)}; it takes a single letter, and no dot.`);
  for (const letter of new Set(rows.join('').replaceAll('.', ''))) if (!Object.hasOwn(looks, letter)) throw new Error(`\`rows\` has the letter ${JSON.stringify(letter)}, which \`looks\` does not have.`);
  for (const kind of THINGS) {
    const [spots, count] = [places[kind] ?? [], things[kind]?.length ?? 0];
    if (spots.length > count) throw new Error(`\`places\` has ${spots.length} \`${kind}\`; the town has ${count}.`);
    for (const spot of spots) if (spot && !(spot.length === 2 && spot.every(Number.isInteger))) throw new Error(`\`places\` has ${JSON.stringify(spot)}; it takes a column and a row, both whole numbers, or null.`);
  }
}

/** A painting of a town whose middle is at `middle`. */
export function placedPainting({ west, north, looks, rows, places = {} }: TownPainting, { x, y }: MapPoint, numberOf: (look: TerrainLook) => number): PlacedPainting {
  const [col, row] = [Math.round(x), 2 * Math.round(y / 2)];
  return {
    west: col + west, north: row + north, rows,
    looks: Object.fromEntries(Object.entries(looks).map(([letter, look]) => [letter, numberOf(look)])),
    places: listsOf(places, spots => spots.map(spot => spot && [col + spot[0], row + spot[1]])),
  };
}

/** What `make` has for each of the `lists` that are there. */
export function listsOf<T, U>(lists: Readonly<Partial<Record<Things, readonly T[]>>>, make: (list: readonly T[], kind: Things) => readonly U[]): Readonly<Partial<Record<Things, readonly U[]>>> {
  return Object.fromEntries(THINGS.flatMap(kind => { const list = lists[kind]; return list ? [[kind, make(list, kind)]] : []; }));
}

/** What of `paintings` is on a part; those that have nothing there are left out. */
export function paintingsOn({ west, north, cols, rows }: MapPart, paintings: readonly PlacedPainting[]): readonly JobPainting[] {
  return paintings.map(({ west: left, north: top, looks, rows: lines }): JobPainting => {
    const from = Math.max(0, west - left);
    const on = lines.flatMap((letters, j) => {
      const row = top + j;
      if (row < north || row >= north + rows) return [];
      const inside = letters.slice(from, Math.max(from, west + cols - left));
      const start = inside.search(/[^.]/);
      return start < 0 ? [] : [[row, left + from + start, inside.slice(start).replace(/\.+$/, '')] as const];
    });
    const seen = new Set(on.flatMap(([, , letters]) => [...letters]));
    return { looks: Object.fromEntries(Object.entries(looks).filter(([letter]) => seen.has(letter))), rows: on };
  }).filter(painting => painting.rows.length > 0);
}

/** Puts what is painted on a part into its `cells`, each painting over those before it. */
export function paintOver({ west, north, cols }: MapPart, paintings: readonly JobPainting[], cells: Int32Array): void {
  for (const { looks, rows } of paintings) {
    for (const [row, from, letters] of rows) {
      for (let i = 0; i < letters.length; i++) if (letters[i] !== '.') cells[(row - north) * cols + from - west + i] = looks[letters[i]];
    }
  }
}
