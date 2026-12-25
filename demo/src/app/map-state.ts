import { DOCUMENT, Injectable, computed, inject, linkedSignal, signal } from '@angular/core';
import {
  BUILTIN_TILE_IDS, SHADES, UNSEEN, drawnCentre, isTileSetId, kindsAt, readTileRecipe,
  type BuiltinTileId, type GridSize, type HexMap, type KindTile, type TerrainLook, type TileParam, type TileProblem, type TileScale, type TileSetId, type TileStyle, type WrittenRecipe,
} from 'pixel-hexmap';
import { recipeOf } from 'pixel-hexmap/draw';
import { vineyard } from '../../../examples/looks';
import { parchment } from '../../../examples/style';
import type { SharedMap } from './share';
import { OWN, START_MAPS, type StartMapId } from './start-maps';
import { written } from './written';

/** The styles of the page: the built-in ones, and one that is written with the package. */
export type StyleId = TileSetId | 'parchment';
/** What a stroke on the map paints: a kind of terrain, or the look of one's own. */
export type Brush = BuiltinTileId | 'own';
export type Tool = 'paint' | 'explore';
/** What is changed of a kind of terrain. */
export type Changes = Omit<KindTile, 'kind'>;

/** What is noted to come back to: of a stroke the cells alone, so that what was chosen since stays. */
type Before = Pick<SharedMap, 'cells'> & Partial<SharedMap> & { readonly ownRecipe?: WrittenRecipe };

/** How far somebody sees, and how far they remember well and at all, in cells. */
const SIGHT = { now: 3, faded: 3.5, old: 4.5 };
const MOST_UNDO = 100;

/** What is on the page, and what can be done to it. */
@Injectable({ providedIn: 'root' })
export class MapState {
  readonly size = signal<GridSize>({ cols: 1, rows: 1 }, { equal: (a, b) => a.cols === b.cols && a.rows === b.rows });
  readonly cells = signal<readonly number[]>([0]);
  readonly styleId = signal<StyleId>('medieval');
  readonly scale = signal<TileScale>('region');
  readonly changes = signal<Readonly<Partial<Record<BuiltinTileId, Changes>>>>({});
  readonly ownText = signal(written(vineyard));
  readonly brush = signal<Brush>('forest');

  readonly fog = signal(false);
  readonly waterMoves = signal(true);
  /** The system asks for less motion, and the stylesheet of the water heeds it. */
  readonly lessMotion = inject(DOCUMENT).defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches ?? false;
  readonly waterFlows = computed(() => this.waterMoves() && !this.lessMotion);
  readonly gridLines = signal(false);
  readonly tool = linkedSignal<Tool>(() => (this.fog() ? 'explore' : 'paint'));
  /** The cells walked over, the last one where the walker is. */
  readonly walked = signal<readonly number[]>([0]);
  readonly here = computed(() => this.walked()[this.walked().length - 1]);

  private readonly before = signal<readonly Before[]>([]);
  readonly canUndo = computed(() => this.before().length > 0);

  readonly style = computed<TileStyle>(() => styleOf(this.styleId(), this.scale()));
  readonly kinds = computed(() => kindsAt(this.scale()));

  /** What {@link ownText} says, and what is wrong in it. */
  readonly ownReading = computed(() => readRecipeText(this.ownText()));
  /** The look of one's own as it could last be read. */
  readonly ownRecipe = linkedSignal<WrittenRecipe | null, WrittenRecipe>({
    source: () => this.ownReading().recipe,
    computation: (recipe, previous) => recipe ?? previous?.value ?? vineyard!,
  });

  readonly looks = computed<readonly TerrainLook[]>(() => [...BUILTIN_TILE_IDS.map(kind => this.lookOf(kind)), this.ownRecipe()]);

  readonly map = computed<HexMap>(() => {
    const base = { ...this.size(), ...this.style(), looks: this.looks(), gridLines: this.gridLines() };
    return this.fog() ? { ...base, ...this.seen(), keepClear: [this.here()] } : { ...base, cells: this.cells() };
  });

  /** Which cells are seen, and how long ago. */
  private readonly seen = computed(() => {
    const { cols } = this.size();
    const centreOf = (cell: number) => drawnCentre(cell % cols, Math.floor(cell / cols));
    const way = this.walked().map(centreOf);
    const here = centreOf(this.here());
    const seen = this.cells().map((look, cell) => {
      const { x, y } = centreOf(cell);
      const near = Math.min(...way.map(at => Math.hypot(at.x - x, at.y - y)));
      const shade = Math.hypot(here.x - x, here.y - y) <= SIGHT.now ? SHADES.now : near <= SIGHT.faded ? SHADES.faded : SHADES.old;
      return { look: near <= SIGHT.old ? look : UNSEEN, shade };
    });
    return { cells: seen.map(({ look }) => look), shades: seen.map(({ shade }) => shade) };
  });

  constructor() {
    this.put(START_MAPS.island.make());
  }

  /** The look of `kind` with what is changed of it. */
  lookOf(kind: BuiltinTileId): KindTile {
    return { kind, ...this.changes()[kind] };
  }

  change(kind: BuiltinTileId, key: TileParam | 'set', value: string | undefined): void {
    this.changes.update(changes => ({ ...changes, [kind]: { ...changes[kind], [key]: value } }));
  }

  reset(kind: BuiltinTileId): void {
    this.changes.update(changes => ({ ...changes, [kind]: undefined }));
  }

  /** Writes the recipe that `kind` is drawn with where one's own is edited, and takes that for the brush. */
  copyToOwn(kind: BuiltinTileId): void {
    this.ownText.set(written(recipeOf(this.lookOf(kind), this.style())));
    this.take('own');
  }

  /** Takes `brush`, to paint with at once. */
  take(brush: Brush): void {
    this.brush.set(brush);
    this.tool.set('paint');
  }

  start(id: StartMapId): void {
    this.note({ ...this.size(), cells: this.cells(), scale: this.scale(), walked: this.walked() });
    this.put(START_MAPS[id].make());
  }

  /** Paints `painted` with the brush, and says whether that changed anything. Where it `begins` a stroke, what was there is noted for {@link undo}. */
  paint(painted: readonly number[], begins: boolean): boolean {
    const brush = this.brush();
    const look = brush === 'own' ? OWN : BUILTIN_TILE_IDS.indexOf(brush);
    const cells = this.cells();
    if (painted.every(cell => cells[cell] === look)) return false;
    if (begins) this.note({ cells });
    const changed = new Set(painted);
    this.cells.set(cells.map((same, cell) => (changed.has(cell) ? look : same)));
    return true;
  }

  undo(): void {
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

  /** The name of what is in `cell`, or of the fog over it. */
  nameAt(cell: number): string {
    const { cells } = this.map();
    return cells[cell] === UNSEEN ? 'not seen yet' : nameOf(BUILTIN_TILE_IDS[cells[cell]] ?? 'own');
  }

  /** All that a link carries, with a recipe that can be read in place of one half written. */
  shared(): SharedMap {
    return {
      ...this.size(), cells: this.cells(), style: this.styleId(), scale: this.scale(), changes: this.changes(),
      own: this.ownReading().recipe ? this.ownText() : written(this.ownRecipe()),
      gridLines: this.gridLines(), fog: this.fog(), walked: this.walked(),
    };
  }

  open(shared: SharedMap): void {
    this.note({ ...this.shared(), own: this.ownText(), ownRecipe: this.ownRecipe() });
    this.put(shared);
  }

  private note(before: Before): void {
    this.before.update(all => [...all.slice(1 - MOST_UNDO), before]);
  }

  private put({ cols, rows, cells, scale, walked, style, changes, own, ownRecipe, gridLines, fog }: Before): void {
    this.cells.set(cells);
    if (cols !== undefined && rows !== undefined) this.size.set({ cols, rows });
    if (scale !== undefined) this.scale.set(scale);
    if (walked !== undefined) this.walked.set(walked);
    if (style !== undefined) this.styleId.set(style);
    if (changes !== undefined) this.changes.set(changes);
    if (own !== undefined) this.ownText.set(own);
    if (ownRecipe !== undefined) this.ownRecipe.set(ownRecipe);
    if (gridLines !== undefined) this.gridLines.set(gridLines);
    if (fog !== undefined) this.fog.set(fog);
  }
}

export function isStyleId(value: unknown): value is StyleId {
  return value === 'parchment' || isTileSetId(value);
}

export function styleOf(id: StyleId, scale: TileScale): TileStyle {
  return { set: id === 'parchment' ? parchment : id, scale };
}

export function nameOf(brush: Brush): string {
  return brush === 'own' ? 'your look' : brush;
}

/** The recipe that `text` holds as JSON, with what is wrong in it. */
export function readRecipeText(text: string): { readonly recipe: WrittenRecipe | null; readonly problems: readonly TileProblem[] } {
  try {
    return readTileRecipe(JSON.parse(text));
  } catch (e) {
    return { recipe: null, problems: [{ path: [], message: `This is no JSON yet: ${(e as Error).message}` }] };
  }
}
