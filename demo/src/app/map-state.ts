import { DOCUMENT, DestroyRef, Injectable, computed, inject, linkedSignal, signal } from '@angular/core';
import {
  FILTERS, TERRAIN_KINDS, UNSEEN, centerOf, isStyleId, readTileRecipe,
  type GridSize, type HexMap, type MapFilter, type MapScale, type StyleAndScale, type StyleId, type TileParam, type TileProblem, type WrittenRecipe,
} from 'pixel-hexmap';
import { recipeOf } from 'pixel-hexmap/draw';
import { parchment } from '../../../examples/style';
import { BUILTIN_BLOCKS, FIRST_BLOCKS, MOST_BLOCKS, copyOf, isSameLook, newBlock, placedOn, readBlockLook, readName, standIn, without, type Block, type BlockLook } from './blocks';
import { Day } from './day';
import { FIRST_RANDOM, FRESH_SEED, MAP_SIZES, MOST_CARRIED, madeOf, makeAside, type RandomSettings } from './random-map';
import type { ReadyMap } from './ready-maps';
import type { SharedMap } from './share';
import { written } from './written';

/** The styles of the page: the built-in ones, and one that is written with the package. */
export type PageStyleId = StyleId | 'parchment';
export type Tool = 'paint' | 'explore';

/** A map with looks of its own, every cell of it seen, and the cells somebody walked over, the last one where they are. */
export interface NewMap extends Pick<HexMap, 'cols' | 'rows' | 'cells' | 'looks' | 'scale'> {
  readonly walked?: readonly number[];
  /** The one it is to be seen in; in the one there is without it. */
  readonly style?: PageStyleId;
}

/** The text of a recipe as somebody types it, the look that could last be read from it, and the block it is of. */
interface Draft extends Pick<Block, 'from' | 'number' | 'look'> {
  readonly text: string;
}

/** What is noted to come back to, only what the step after it changes; `writes` is the place of the block whose recipe that step writes, `turn` the one of {@link MapState.makeRandom}. */
type Before = Partial<SharedMap> & { readonly random?: RandomSettings; readonly draft?: Draft | null; readonly writes?: number; readonly turn?: symbol };

/** How far somebody sees, and how far they remember well and at all, in cells. */
const SIGHT = { now: 3, faded: 3.5, old: 4.5 };
const MOST_UNDO = 100;
/** The most cells that are kept for that, but for the last few steps. */
const MOST_UNDO_CELLS = 20_000_000;
const LEAST_UNDO = 5;
const FIRST_CHOSEN = TERRAIN_KINDS.indexOf('forest');

/** What is on the page, and what can be done to it. */
@Injectable({ providedIn: 'root' })
export class MapState {
  readonly size = signal<GridSize>({ cols: 1, rows: 1 }, { equal: (a, b) => a.cols === b.cols && a.rows === b.rows });
  /** For each cell the place of its block in {@link blocks}. */
  readonly cells = signal<readonly number[]>([0]);
  readonly styleId = signal<PageStyleId>('medieval');
  readonly scale = signal<MapScale>('region');
  readonly blocks = signal<readonly Block[]>(FIRST_BLOCKS);
  /** The place of the block to paint with, whose settings and recipe show. */
  readonly chosen = linkedSignal<readonly Block[], number>({
    source: this.blocks,
    computation: (blocks, previous) => {
      const was = previous?.source[previous.value];
      const place = blocks.findIndex(({ from, number }) => from === was?.from && number === was.number);
      return place < 0 ? FIRST_CHOSEN : place;
    },
  });
  readonly block = computed(() => this.blocks()[this.chosen()]);
  /** The chosen block is not one of those that are always there. */
  readonly isAdded = computed(() => this.chosen() >= BUILTIN_BLOCKS.length);
  readonly isFull = computed(() => this.blocks().length >= MOST_BLOCKS);

  readonly fog = signal(false);
  readonly waterMoves = signal(true);
  private readonly stillness = inject(DOCUMENT).defaultView?.matchMedia('(prefers-reduced-motion: reduce)');
  private readonly isStill = signal(this.stillness?.matches ?? false);
  /** The system asks for less motion, and the water heeds that by itself. */
  readonly lessMotion = this.isStill.asReadonly();
  readonly gridLines = signal(false);
  readonly tool = linkedSignal<Tool>(() => (this.fog() ? 'explore' : 'paint'));
  /** The cells walked over, the last one where the walker is. */
  readonly walked = signal<readonly number[]>([0]);
  readonly here = computed(() => this.walked()[this.walked().length - 1]);
  /** The ready-made map that was opened, whatever was painted over it since; null for any other. */
  private readonly readyMap = signal<ReadyMap | null>(null);
  readonly ready = this.readyMap.asReadonly();
  /** What it shows from close up; null for a map to paint and walk on. */
  readonly near = computed(() => this.ready()?.near ?? null);
  /** The blocks that came with ready-made maps, as they came: a changed one is another object. */
  private readonly brought = new WeakSet<Block>();
  private readonly opening = signal<{ readonly isFar: boolean }>({ isFar: false });
  /** Another object each time the map is replaced, by a new one or by one that comes back; not when somebody paints or walks. One that `isFar` is to be seen from as far away as can be. */
  readonly opened = this.opening.asReadonly();

  private readonly before = signal<readonly Before[]>([]);
  readonly canUndo = computed(() => this.making() !== null || this.before().length > 0);
  /** Somebody is at the name of the chosen block: what they type is in its field alone until they are done. */
  readonly isNaming = signal(false);
  /** All that somebody can be at here: another object once they did anything since. */
  readonly moment = computed<object>(() => ({ ...this.shared(), chosen: this.chosen(), tool: this.tool(), draft: this.draft(), isNaming: this.isNaming() }));

  private readonly freshSeed = inject(FRESH_SEED);
  /** What the last random map was made with, and the next one is but for its seed; a link carries it only with a map of it that is too large to carry each cell. */
  readonly random = signal<RandomSettings>({ ...FIRST_RANDOM, seed: this.freshSeed() });
  private readonly made = computed(() => madeOf(this.random()));
  /** The random map that is being made, or without `random` the one of {@link awaited}, which shows once it is there. */
  private readonly making = signal<{ readonly random?: RandomSettings; readonly stop: () => void } | null>(null);
  readonly isMaking = computed(() => this.making() !== null);
  /** What the page waits for is there already, somewhere else. */
  readonly isOpening = computed(() => this.making() !== null && !this.making()?.random);
  /** {@link random}, or what the one that is being made will have been made with. */
  readonly asked = computed(() => this.making()?.random ?? this.random());
  /** The map there is is the one of {@link random}, with nothing painted over. */
  readonly isRandom = computed(() => this.shows(this.made()));

  readonly style = computed<StyleAndScale>(() => styleOf(this.styleId(), this.scale()));

  private readonly draft = signal<Draft | null>(null);
  /** The recipe of the chosen block as text; null for a block with a built-in picture. */
  readonly recipeText = computed(() => {
    const { from, number, look } = this.block();
    if ('kind' in look) return null;
    const draft = this.draft();
    return draft && draft.from === from && draft.number === number && isSameLook(draft.look, look) ? draft.text : written(look);
  });

  readonly map = computed<HexMap>(() => {
    const base = { ...this.size(), ...this.style(), looks: this.blocks().map(({ look }) => look), gridLines: this.gridLines() };
    if (!this.fog()) return { ...base, cells: this.cells() };
    const { near } = this.sight();
    return { ...base, cells: this.cells().map((place, cell) => (near.has(cell) ? place : UNSEEN)) };
  });

  /** How far from the walk each cell is that was ever seen, and what lies over those that are out of sight, twice where they are half forgotten. The same while somebody paints. */
  private readonly sight = computed(() => {
    const size = this.size();
    const [near, now] = [cellsNear(size, this.walked(), SIGHT.old), cellsNear(size, [this.here()], SIGHT.now)];
    const over = (least: number): MapFilter => ({ ...FILTERS.remembered, cells: [...near.keys()].filter(cell => !now.has(cell) && near.get(cell)! > least).sort((a, b) => a - b) });
    return { near, filters: [over(-1), over(SIGHT.faded)] };
  });
  private readonly day = inject(Day);
  /** What lies over the map: the light of the hour, and the fog. */
  readonly filters = computed(() => [this.day.filter(), ...(this.fog() ? this.sight().filters : [])]);

  constructor() {
    const follow = ({ matches }: MediaQueryListEvent) => this.isStill.set(matches);
    this.stillness?.addEventListener('change', follow);
    inject(DestroyRef).onDestroy(() => this.stillness?.removeEventListener('change', follow));
    this.makeRandom({});
    this.forget();
  }

  /** Takes the block at `place`, to paint with at once. A text that cannot be read is dropped once another block is taken. */
  take(place: number): void {
    if (place !== this.chosen()) this.draft.set(null);
    this.chosen.set(place);
    this.tool.set('paint');
  }

  /** Adds a copy of the chosen block and takes it. */
  copy(): void {
    this.addCopy(this.block().look);
  }

  /** Adds a block with the recipe that the chosen one is drawn with in the style of the map, and takes it. */
  copyAsRecipe(): void {
    this.addCopy(readBlockLook(recipeOf(this.block().look, this.style()))!);
  }

  private addCopy(look: BlockLook): void {
    if (this.isFull()) return;
    this.add(copyOf(this.blocks(), { ...this.block(), look }));
    this.take(this.blocks().length - 1);
  }

  /** Adds a block of `look` that is called after `name`, and takes it if {@link moment} is still the same. Null where there is no room. */
  addMade(look: BlockLook, name: string, moment: object): Block | null {
    if (this.isFull()) return null;
    const [added, isTaken] = [newBlock(this.blocks(), look, name), this.moment() === moment];
    this.add(added);
    if (isTaken) this.take(this.blocks().length - 1);
    return added;
  }

  private add(block: Block): void {
    const blocks = this.blocks();
    this.note({ blocks });
    this.blocks.set([...blocks, block]);
  }

  /** Takes the chosen block away, if it is an added one; what stands in for it on the map is chosen instead. */
  remove(): void {
    if (!this.isAdded()) return;
    const [gone, before] = [this.chosen(), { blocks: this.blocks(), cells: this.cells() }];
    this.note(before);
    this.put(without(before, gone));
    this.chosen.set(standIn(before.blocks[gone].look));
  }

  /** Calls the chosen block `name`, or after what it comes from where nothing is in that. */
  rename(name: string): void {
    const read = readName(name);
    if (read === this.block().name) return;
    this.note({ blocks: this.blocks() });
    this.replace({ name: read });
  }

  /** Changes a setting of the chosen block, in the place of a recipe half written; the style of the map counts without a `value` for `style`. */
  set(key: TileParam | 'style', value: string | undefined): void {
    this.changeLook(readBlockLook({ ...this.block().look, [key]: value })!);
  }

  /** Takes every setting of the chosen block back, if it has a built-in picture. */
  reset(): void {
    const { look } = this.block();
    if ('kind' in look) this.changeLook({ kind: look.kind });
  }

  /** Writes the recipe of the chosen block, if it has one; what is typed on end is one step to undo. */
  writeRecipe(text: string): void {
    const [{ from, number, look }, place] = [this.block(), this.chosen()];
    if ('kind' in look) return;
    if (this.before().at(-1)?.writes !== place) this.note({ blocks: this.blocks(), draft: this.draft(), writes: place });
    const read = readBlockLook(readRecipeText(text).recipe) ?? look;
    if (read !== look) this.replace({ look: read });
    this.draft.set({ from, number, look: read, text });
  }

  private changeLook(look: BlockLook): void {
    this.note({ blocks: this.blocks(), draft: this.draft() });
    this.replace({ look });
    this.draft.set(null);
  }

  private replace(changed: Partial<Block>): void {
    const chosen = this.chosen();
    this.blocks.update(blocks => blocks.map((block, place) => (place === chosen ? { ...block, ...changed } : block)));
  }

  /** Puts `map` in the place of the one there is, with a block for each look it uses, as {@link placedOn} finds them; those that came with other ready-made maps go when one is opened. False, with nothing changed, where there would be too many. */
  show(map: NewMap | ReadyMap): boolean {
    const isReady = 'id' in map;
    const kept = isReady ? this.blocks().filter(block => !this.brought.has(block)) : this.blocks();
    const placed = this.placed(map, kept);
    if (!placed) return false;
    if (isReady) for (const block of placed.blocks!) if (!kept.includes(block)) this.brought.add(block);
    this.noteMap({ ...(map.style && { style: this.styleId() }), ...(isReady && map.near && { gridLines: this.gridLines(), fog: this.fog() }) });
    this.put(placed);
    return true;
  }

  /** The map there is has every cell as `map` has it. */
  shows(map: NewMap): boolean {
    return this.hasCells(placedOn(this.blocks(), map)?.cells ?? []);
  }

  private hasCells(other: readonly number[]): boolean {
    const cells = this.cells();
    return other.length === cells.length && other.every((place, cell) => place === cells[cell]);
  }

  /** Shows the random map of the settings there are, with `changed` among them. What is changed on end in one `turn` is one step to undo. */
  makeRandom(changed: Partial<RandomSettings>, turn = Symbol()): void {
    const random = { ...this.asked(), ...changed };
    const show = () => {
      if (this.before().at(-1)?.turn !== turn) this.noteMap({ turn });
      // It names nothing but kinds, whose blocks are always there.
      this.put({ ...this.placed(madeOf(random))!, random });
    };
    this.stopMaking();
    const stop = makeAside(random, show);
    if (stop) this.making.set({ random, stop });
    else show();
  }

  /** Has the page wait for a map that is `coming`, and gives it; undefined where another one was asked for since, or the wait given up. */
  async awaited<T>(coming: Promise<T>): Promise<T | undefined> {
    this.stopMaking();
    const making = { stop: () => undefined };
    this.making.set(making);
    const came = await coming.then(map => ({ map }), (error: unknown) => ({ error }));
    if (this.making() !== making) return undefined;
    this.making.set(null);
    if ('error' in came) throw came.error;
    return came.map;
  }

  /** There is nothing but `shared` on the page, wherever somebody walked. */
  isAs({ cells, blocks, style, gridLines, fog }: SharedMap): boolean {
    return style === this.styleId() && gridLines === this.gridLines() && fog === this.fog() && JSON.stringify(blocks) === JSON.stringify(this.blocks()) && this.hasCells(cells);
  }

  private stopMaking(): void {
    this.making()?.stop();
    this.making.set(null);
  }

  /** Shows a random map with another seed. */
  another(): void {
    this.makeRandom({ seed: this.freshSeed() });
  }

  private placed(map: NewMap | ReadyMap, blocks = this.blocks()): Before | null {
    const { cols, rows, scale = 'region', walked = [0], style } = map;
    const placed = placedOn(blocks, map);
    return placed && { cols, rows, ...placed, scale, walked, style, ready: 'id' in map ? map : undefined };
  }

  private noteMap(more: Before = {}): void {
    this.note({ ...this.size(), cells: this.cells(), blocks: this.blocks(), scale: this.scale(), walked: this.walked(), random: this.random(), ready: this.ready() ?? undefined, ...more });
  }

  /** Paints `painted` with the chosen block, and says whether that changed anything. Where it `begins` a stroke, what was there is noted for {@link undo}. */
  paint(painted: readonly number[], begins: boolean): boolean {
    const [cells, chosen] = [this.cells(), this.chosen()];
    if (painted.every(cell => cells[cell] === chosen)) return false;
    if (begins) this.note({ cells });
    const changed = new Set(painted);
    this.cells.set(cells.map((same, cell) => (changed.has(cell) ? chosen : same)));
    return true;
  }

  /** Takes the last step back, or gives up the map that is being made. */
  undo(): void {
    if (this.making()) return this.stopMaking();
    const before = this.before();
    if (before.length === 0) return;
    this.put(before[before.length - 1]);
    this.before.set(before.slice(0, -1));
  }

  /** Forgets what could be undone. */
  forget(): void {
    this.before.set([]);
  }

  walk(cell: number): void {
    if (cell !== this.here()) this.walked.update(walked => [...walked, cell].slice(-200));
  }

  /** The block that shows in `cell`; null where fog lies over it. */
  blockAt(cell: number): Block | null {
    return this.blocks()[this.map().cells[cell]] ?? null;
  }

  /** All that a link carries. */
  shared(): SharedMap {
    const random = this.random();
    const ready = this.ready();
    const { cols, rows } = this.size();
    const isLarge = cols * rows > MOST_CARRIED;
    const isOfRandom = isLarge && !ready && MAP_SIZES[random.size].cols === cols && MAP_SIZES[random.size].rows === rows;
    return {
      cols, rows, ...(isOfRandom && { random }), ...(isLarge && ready && { ready }), cells: this.cells(), blocks: this.blocks(), style: this.styleId(), scale: this.scale(),
      gridLines: this.gridLines(), fog: this.fog(), walked: this.walked(),
    };
  }

  open(shared: SharedMap): void {
    this.note({ ...this.shared(), random: this.random(), ready: this.ready() ?? undefined });
    const came = shared.ready ? asItComes(shared.ready).blocks.slice(FIRST_BLOCKS.length).map(block => JSON.stringify(block)) : [];
    for (const block of shared.blocks) if (came.includes(JSON.stringify(block))) this.brought.add(block);
    this.put(shared);
  }

  private note(before: Before): void {
    const most = Math.min(MOST_UNDO, Math.max(LEAST_UNDO, Math.floor(MOST_UNDO_CELLS / this.cells().length)));
    this.before.update(all => [...all.slice(1 - most), before]);
  }

  private put({ cols, rows, cells, blocks, draft, scale, walked, random, ready, style, gridLines, fog }: Before): void {
    if (cols !== undefined && rows !== undefined) this.size.set({ cols, rows });
    if (cells !== undefined) this.cells.set(cells);
    if (blocks !== undefined) this.blocks.set(blocks);
    if (draft !== undefined) this.draft.set(draft);
    if (scale !== undefined) this.scale.set(scale);
    // Only a whole map comes with a walk.
    if (walked !== undefined) {
      this.stopMaking();
      this.walked.set(walked);
      this.readyMap.set(ready ?? null);
      this.opening.set({ isFar: ready !== undefined && this.cells().length > MOST_CARRIED });
    }
    if (random !== undefined) this.random.set(random);
    if (style !== undefined) this.styleId.set(style);
    if (gridLines !== undefined) this.gridLines.set(gridLines);
    if (fog !== undefined) this.fog.set(fog);
    // Neither shows on a map that is to be looked at alone, and nobody could turn them off there.
    if (this.near()) {
      this.gridLines.set(false);
      this.fog.set(false);
    }
  }
}

/** `map` as a page that was just opened shows it. */
export function asItComes(ready: ReadyMap): SharedMap {
  const { cols, rows, scale = 'region', style = 'medieval', walked = [0] } = ready;
  return { cols, rows, ...placedOn(FIRST_BLOCKS, ready)!, style, scale, walked, gridLines: false, fog: false, ready };
}

/** How far each cell is from the nearest of `middles`, for those not farther from it than `most`, by the cell. */
function cellsNear(size: GridSize, middles: readonly number[], most: number): ReadonlyMap<number, number> {
  const near = new Map<number, number>();
  const reach = Math.ceil(most) + 1;
  for (const middle of middles) {
    const { x, y } = centerOf(size, middle);
    const [col, row] = [middle % size.cols, Math.floor(middle / size.cols)];
    for (let r = Math.max(0, row - reach); r <= Math.min(size.rows - 1, row + reach); r++) {
      for (let c = Math.max(0, col - reach); c <= Math.min(size.cols - 1, col + reach); c++) {
        const cell = r * size.cols + c;
        const at = centerOf(size, cell);
        const by = Math.hypot(at.x - x, at.y - y);
        if (by <= most && by < (near.get(cell) ?? Infinity)) near.set(cell, by);
      }
    }
  }
  return near;
}

export function isPageStyleId(value: unknown): value is PageStyleId {
  return value === 'parchment' || isStyleId(value);
}

export function styleOf(id: PageStyleId, scale: MapScale): StyleAndScale {
  return { style: id === 'parchment' ? parchment : id, scale };
}

/** What `text` holds: a recipe with what is wrong in it, or what keeps it from being JSON. */
export function readRecipeText(text: string): { readonly recipe: WrittenRecipe | null; readonly problems: readonly TileProblem[]; readonly noJson?: string } {
  try {
    return readTileRecipe(JSON.parse(text));
  } catch (e) {
    return { recipe: null, problems: [], noJson: (e as Error).message };
  }
}
