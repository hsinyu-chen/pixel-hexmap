import { emptyLike, putPiece, resized, type PictureSize } from './canvases.js';
import { layFilters, layLights, layersOf, type FilterLayer } from './filter-layers.js';
import { joinedBox, type HexScene, type PixelBox } from './hex-scene.js';
import { areLitBy, type MapFilter } from './map-filter.js';
import { ALL, FilterPart, type MapCanvases, type PiecePainter } from './map-canvases.js';
import { regionPainter } from './tile-filter.js';
import type { Land } from './tile-land.js';

/** The picture of a filter over some cells. */
class Region extends FilterPart {
  constructor(private readonly filter: MapFilter, readonly canvas: HTMLCanvasElement) {
    super();
  }

  /** Whether it is the picture of `filter` too. */
  isOf({ cells, color, opacity }: MapFilter): boolean {
    return this.filter.cells === cells && this.filter.color === color && this.filter.opacity === opacity;
  }

  painter(land: Land): PiecePainter {
    const paint = regionPainter(land, this.filter);
    return piece => {
      const pixels = paint(piece);
      return () => putPiece(this.canvas, pixels, piece);
    };
  }
}

/** Filters, and the pictures of those over some cells in their order. */
interface Layers {
  readonly filters: readonly MapFilter[];
  readonly regions: readonly Region[];
}

const NOTHING: Layers = { filters: [], regions: [] };

/** The canvas that filters lie on, over the canvases of a `map`. */
export class FilterCanvas {
  canvas: HTMLCanvasElement | null = null;
  /** Is told whenever what lies there changed, in `box` alone or everywhere. */
  onLaid: (box?: PixelBox) => void = () => undefined;
  /** What is to lie there, and what does until all that takes is painted. */
  private wanted = NOTHING;
  private laid = NOTHING;
  /** Whether all that is wanted lies there, or comes to as the map is painted. */
  isLaid = true;

  constructor(private readonly map: MapCanvases) {}

  get size(): PictureSize {
    return this.map.picture;
  }

  /** Whether patterns have their `lit` colours under what lies there. */
  get areLit(): boolean {
    return areLitBy(this.laid.filters);
  }

  /** The first part of what is wanted that is not painted to its end; null for none. */
  unfinished(): FilterPart | null {
    return this.partsOf(this.wanted).find(({ left }) => left) ?? null;
  }

  /**
   * Lays `filters` on `canvas` from now on. Where none lie there yet they wait for the guides, and until all of their regions are painted those before stay in
   * their place, unless `isEmpty` says that there is no map to see.
   */
  take(canvas: HTMLCanvasElement, filters: readonly MapFilter[], isEmpty: boolean): void {
    const known = this.regions();
    this.canvas = canvas;
    const regions: Region[] = [];
    for (const filter of filters) {
      if (filter.cells) regions.push([...known, ...regions].find(region => region.isOf(filter)) ?? new Region(filter, emptyLike(this.map.picture)));
    }
    const wanted = { filters, regions };
    this.isLaid = isEmpty || this.partsOf(wanted).every(({ left }) => !left);
    const isWaiting = this.laid.filters.length === 0 && this.map.guides.left !== null;
    this.change(wanted, this.isLaid ? wanted : isWaiting ? this.laid : { filters, regions: this.laid.regions });
  }

  /** Lays the filters over a map of `size` that is there at once in place of the one before, with the guides it has, and leaves all regions to be painted anew. */
  startOver(size: PictureSize): void {
    for (const region of this.regions()) {
      resized(region.canvas, size);
      region.left = ALL;
    }
    this.change(this.wanted, { ...this.laid, filters: this.wanted.filters });
    this.isLaid = false;
    this.lay();
  }

  /**
   * Readies the parts of the filters for a map that differs from the one before in `box`. Gives those to be painted along with it there: all that are wanted but the
   * ones that more is left of than that. On an empty canvas they show as they are painted.
   */
  follow(scene: HexScene, size: PictureSize, box: PixelBox, isEmpty: boolean): readonly FilterPart[] {
    if (isEmpty) {
      this.change(this.wanted, this.wanted);
      // What lay over the map before would show over nothing.
      if (this.canvas && resized(this.canvas, size)) this.onLaid();
    }
    for (const region of this.regions()) if (resized(region.canvas, size)) region.left = ALL;
    for (const part of [this.map.guides, ...this.regions()]) part.left = joinedBox(part.left, box, scene);
    const parts = new Set([...this.partsOf(this.wanted), ...this.partsOf(this.laid)]);
    const along = [...parts].filter(({ left }) => left && left.left >= box.left && left.top >= box.top && left.right <= box.right && left.bottom <= box.bottom);
    this.isLaid = this.wanted === this.laid && along.length === parts.size;
    return along;
  }

  /** Lays what is wanted, all of it painted, in place of what was before. */
  finish(): void {
    if (this.isLaid) return;
    this.change(this.wanted, this.wanted);
    this.isLaid = true;
    this.lay();
  }

  /** Whether anything shines through the filters that lie there. */
  get shines(): boolean {
    const { lights, shining } = this.map.guides;
    return (lights ?? shining) !== null && this.laid.filters.some(filter => (filter.lights ?? 0) > 0);
  }

  /** Lays the filters anew, in `box` alone or everywhere. */
  lay(box?: PixelBox): void {
    if (!this.canvas) return;
    layFilters(this.canvas, this.map, this.layers(), box);
    this.onLaid(box);
  }

  /** {@link layLights} of the filters that lie there. */
  layLights(canvas: HTMLCanvasElement, box?: PixelBox): void {
    layLights(canvas, this.map.guides, this.layers(), box);
  }

  /** Lets the pictures of all regions go; what lies on the canvas stays. */
  dispose(): void {
    this.change(NOTHING, NOTHING);
    this.canvas = null;
  }

  private layers(): readonly FilterLayer[] {
    return layersOf(this.laid.filters, this.laid.regions.map(({ canvas }) => canvas));
  }

  /** All that is painted for `layers`. */
  private partsOf({ filters, regions }: Layers): readonly FilterPart[] {
    return filters.length > 0 ? [this.map.guides, ...regions] : [];
  }

  /** All regions with a canvas, each once. */
  private regions(): readonly Region[] {
    return [...new Set([...this.wanted.regions, ...this.laid.regions])];
  }

  private change(wanted: Layers, laid: Layers): void {
    for (const region of this.regions()) if (!wanted.regions.includes(region) && !laid.regions.includes(region)) region.canvas.width = 0;
    [this.wanted, this.laid] = [wanted, laid];
  }
}
