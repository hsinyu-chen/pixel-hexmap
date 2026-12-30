import { STYLE_IDS, TERRAIN_KINDS, isBuiltinLook, isOwnLook, readLook, type BuiltinLook, type HexMap, type TileParamValues, type WrittenRecipe } from 'pixel-hexmap';
import { paramsOf, recipeOf } from 'pixel-hexmap/draw';
import { vineyard } from '../../../examples/looks';

/** What a block can come from, in the order of the list: a kind of terrain, the vineyard of the examples, or a recipe that somebody wrote. */
export const ORIGINS = [...TERRAIN_KINDS, 'vineyard', 'recipe'] as const;
export type Origin = typeof ORIGINS[number];

/** A kind is written as a mapping here, never as its mere name. */
export type BlockLook = Exclude<BuiltinLook, string> | WrittenRecipe;

/** Something to paint with. No two have the same `from` and `number`. */
export interface Block {
  /** The kind of `look` where that has one. */
  readonly from: Origin;
  /** Which of those from there it is, counted from 1. */
  readonly number: number;
  /** The name somebody gave it; without one it goes by `from` and `number`. */
  readonly name?: string;
  /** As {@link readBlockLook} gives it. */
  readonly look: BlockLook;
}

/** The blocks that are always there, first in every list and each at the place of its kind. */
export const BUILTIN_BLOCKS: readonly Block[] = TERRAIN_KINDS.map(kind => ({ from: kind, number: 1, look: { kind } }));
/** The most blocks beside {@link BUILTIN_BLOCKS}. */
export const MOST_ADDED = 60;
export const MOST_BLOCKS = BUILTIN_BLOCKS.length + MOST_ADDED;
export const LONGEST_NAME = 40;

const MOST_NUMBER = 9999;

/** The look that `raw`, plain data, describes, written in one way whatever says the same; null where it describes none but the plain colour. */
export function readBlockLook(raw: unknown): BlockLook | null {
  const { look } = readLook(raw);
  if (!look || !(isOwnLook(look) || isBuiltinLook(look))) return null;
  return Object.fromEntries(Object.entries(look).filter(([key, value]) => value !== 'normal' || !isNormalAnyway(look, key as keyof TileParamValues))) as unknown as BlockLook;
}

/** Whether `look` has the setting `key` at normal in every style where it does not name it. */
function isNormalAnyway(look: BlockLook, key: keyof TileParamValues): boolean {
  return isOwnLook(look) || STYLE_IDS.every(style => paramsOf(recipeOf(look.kind, { style }))[key] === 'normal');
}

/** Whether both, as {@link readBlockLook} gives them, are drawn the same. */
export function isSameLook(a: BlockLook, b: BlockLook): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

const VINEYARD = readBlockLook(vineyard)!;
/** The blocks of a page that was just opened, one of them with a look written with the package. */
export const FIRST_BLOCKS: readonly Block[] = [...BUILTIN_BLOCKS, { from: 'vineyard', number: 1, look: VINEYARD }];

/** `raw` as a name, on one line; undefined where nothing is left of it. */
export function readName(raw: unknown): string | undefined {
  return typeof raw === 'string' ? cut(raw.replace(/\s+/gu, ' ').trim(), LONGEST_NAME) || undefined : undefined;
}

/** `text` cut to `length`, at the end of a word unless that would take half of it. */
function cut(text: string, length: number): string {
  const letters = [...text];
  if (letters.length <= length) return text;
  const space = letters.lastIndexOf(' ', length);
  return letters.slice(0, space > length / 2 ? space : length).join('').trimEnd();
}

function nextNumber(blocks: readonly Block[], from: Origin): number {
  return 1 + Math.max(0, ...blocks.filter(block => block.from === from).map(({ number }) => number));
}

/** `block` with a number of its own among `blocks`, and a name of its own where it has one. */
export function copyOf(blocks: readonly Block[], block: Block): Block {
  return { ...block, number: nextNumber(blocks, block.from), name: block.name && nameBeside(blocks, block.name) };
}

/** A block of `look`, which comes from no other one, called `name` or, where one of `blocks` is, that with a number behind it. */
export function newBlock(blocks: readonly Block[], look: BlockLook, name: string): Block {
  const read = readName(name);
  const isTaken = read !== undefined && blocks.some(block => block.name === read);
  return { from: 'recipe', number: nextNumber(blocks, 'recipe'), name: isTaken ? nameBeside(blocks, read) : read, look };
}

/** `name` with the next number behind it that none of `blocks` has. */
function nameBeside(blocks: readonly Block[], name: string): string {
  const [, base, last = '1'] = /^(.*?)(?: (\d{1,4}))?$/u.exec(name)!;
  const taken = new Set(blocks.map(block => block.name));
  for (let number = Number(last) + 1; ; number++) {
    const next = `${cut(base, LONGEST_NAME - ` ${number}`.length)} ${number}`;
    if (!taken.has(next)) return next;
  }
}

/** The cells of a map and the blocks they count on. */
export interface Placed {
  readonly blocks: readonly Block[];
  readonly cells: readonly number[];
}

/**
 * `map`, every cell of it seen, on `blocks`. A kind without settings is the block that is always there for it, whatever that is set to;
 * any other look is the first block of the same content, or one that is added. Null where those would be more than {@link MOST_BLOCKS}.
 */
export function placedOn(blocks: readonly Block[], { cells, looks }: Pick<HexMap, 'cells' | 'looks'>): Placed | null {
  const all = [...blocks];
  const places = new Map<number, number>();
  for (const index of [...new Set(Array.from(cells))].sort((a, b) => a - b)) {
    // A plain one has a colour by its index, which is another one in this list.
    const look = readBlockLook(looks[index]) ?? readBlockLook(recipeOf(readLook(looks[index]).look, {}, index))!;
    const isBare = 'kind' in look && Object.keys(look).length === 1;
    let place = isBare ? TERRAIN_KINDS.indexOf(look.kind) : all.findIndex(block => isSameLook(block.look, look));
    if (place < 0) {
      const from = 'kind' in look ? look.kind : isSameLook(look, VINEYARD) ? 'vineyard' : 'recipe';
      place = all.push({ from, number: nextNumber(all, from), look }) - 1;
    }
    places.set(index, place);
  }
  return all.length > MOST_BLOCKS ? null : { blocks: all, cells: Array.from(cells, index => places.get(index)!) };
}

/** The place in every list of what stands in for `look` once its block is gone. */
export function standIn(look: BlockLook): number {
  return TERRAIN_KINDS.indexOf('kind' in look ? look.kind : 'grass');
}

/** `cells` and `blocks` without the added block at `gone`, whose cells take its {@link standIn}. */
export function without({ blocks, cells }: Placed, gone: number): Placed {
  const becomes = standIn(blocks[gone].look);
  return {
    blocks: blocks.filter((_, place) => place !== gone),
    cells: cells.some(place => place >= gone) ? cells.map(place => (place === gone ? becomes : place > gone ? place - 1 : place)) : cells,
  };
}

/** A list of blocks that was written down, and for each place in it the one its block has now. */
export interface ReadBlocks {
  readonly blocks: readonly Block[];
  readonly places: readonly number[];
}

/**
 * The list `raw` is, which anybody can have written, also with a page that had fewer kinds: the blocks that are always there go by what they come from,
 * wherever they are in it. Grass for a look that cannot be read; null where it is no list or too long.
 */
export function readBlocks(raw: unknown): ReadBlocks | null {
  if (!Array.isArray(raw) || raw.length > MOST_BLOCKS) return null;
  const given = raw.map((item: unknown) => (typeof item === 'object' && item !== null ? item : {}) as Readonly<Record<string, unknown>>);
  const placeOf = BUILTIN_BLOCKS.map(({ from, number }) => given.findIndex(one => one['from'] === from && one['number'] === number));
  const blocks = BUILTIN_BLOCKS.map((builtin, kind) => readBuiltin(builtin, given[placeOf[kind]]));
  const places = given.map((one, place) => {
    const kind = placeOf.indexOf(place);
    return kind >= 0 ? kind : blocks.push(readAdded(blocks, one)) - 1;
  });
  return blocks.length > MOST_BLOCKS ? null : { blocks, places };
}

function readBuiltin(builtin: Block, given: Readonly<Record<string, unknown>> = {}): Block {
  const look = readBlockLook(given['look']);
  return { ...builtin, name: readName(given['name']), look: look && 'kind' in look && look.kind === builtin.from ? look : builtin.look };
}

/** The block `given` is, with a number of its own among `blocks`. */
function readAdded(blocks: readonly Block[], given: Readonly<Record<string, unknown>>): Block {
  const look = readBlockLook(given['look']) ?? { kind: 'grass' };
  const from = 'kind' in look ? look.kind : ORIGINS.find(origin => origin === given['from']) ?? 'recipe';
  const number = given['number'];
  const isFree = typeof number === 'number' && Number.isInteger(number) && number > 0 && number <= MOST_NUMBER && !blocks.some(block => block.from === from && block.number === number);
  return { from, number: isFree ? number : nextNumber(blocks, from), name: readName(given['name']), look };
}
