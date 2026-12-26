import { joinedBox, type HexScene, type PixelBox } from './hex-scene.js';
import { areLitBy, type MapFilter } from './map-filter.js';
import { ALL, FilterPart, emptyLike, putPixels, resized, type MapCanvases, type PictureSize, type PiecePainter } from './map-canvases.js';
import { regionPainter } from './tile-filter.js';
import type { Land } from './tile-land.js';
import { LIGHT_CLEARS } from './tile-lights.js';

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
      const { left, top, right, bottom } = piece;
      return () => (pixels ? putPixels(this.canvas, pixels, left, top) : this.canvas.getContext('2d')?.clearRect(left, top, right - left, bottom - top));
    };
  }
}

/** Filters, and the pictures of those over some cells in their order. */
interface Layers {
  readonly filters: readonly MapFilter[];
  readonly regions: readonly Region[];
}

const NOTHING: Layers = { filters: [], regions: [] };

/** How bright the ground that shines is among the HDR lights: a whole sea of lava as bright as a window would dazzle. */
const HDR_GROUND = 0.7;

/** What lays colours and other canvases on one. */
interface Compositor {
  readonly fill: (color: string, how: GlobalCompositeOperation, opacity: number) => void;
  readonly draw: (from: HTMLCanvasElement | null, how: GlobalCompositeOperation, opacity: number) => void;
}

/** Empties `box` of `canvas`, or all of it, and lays there what `lay` does; nothing on a canvas without a pixel or a 2D context. */
function composed(canvas: HTMLCanvasElement, box: PixelBox | undefined, lay: (on: Compositor) => void): void {
  const context = canvas.getContext('2d');
  const { left, top, right, bottom } = box ?? { left: 0, top: 0, right: canvas.width, bottom: canvas.height };
  const [width, height] = [right - left, bottom - top];
  if (!context || width === 0 || height === 0) return;
  const how = (composite: GlobalCompositeOperation, opacity: number) => {
    context.globalCompositeOperation = composite;
    context.globalAlpha = opacity;
  };
  context.save();
  // `destination-in` would clear all of the canvas outside the box.
  context.beginPath();
  context.rect(left, top, width, height);
  context.clip();
  context.clearRect(left, top, width, height);
  lay({
    fill: (color, composite, opacity) => {
      how(composite, opacity);
      context.fillStyle = color;
      context.fillRect(left, top, width, height);
    },
    draw: (from, composite, opacity) => {
      if (!from || opacity === 0) return;
      how(composite, opacity);
      context.drawImage(from, left, top, width, height, left, top, width, height);
    },
  });
  context.restore();
}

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
    const { canvas, map: { picture, guides } } = this;
    if (!canvas) return;
    resized(canvas, picture);
    composed(canvas, box, ({ fill, draw }) => {
      for (const { color, opacity, lights = 0, region } of this.layers()) {
        if (region) {
          draw(region.canvas, 'source-over', 1);
          continue;
        }
        fill(color, 'source-over', opacity);
        draw(guides.shining, 'destination-out', lights);
        for (let i = 0; i < LIGHT_CLEARS; i++) draw(guides.lights, 'destination-out', lights);
        draw(guides.lights, 'source-over', lights);
      }
      if (this.laid.filters.length === 0) return;
      draw(guides.unseen, 'source-atop', 1);
      // Where nothing of the map is painted yet nothing lies over it.
      draw(picture, 'destination-in', 1);
    });
    this.onLaid(box);
  }

  /** Lays on `canvas`, in `box` alone or everywhere, what shines through the filters in its own colours, as much of it as those over it and the dark leave. */
  layLights(canvas: HTMLCanvasElement, box?: PixelBox): void {
    const { guides } = this.map;
    composed(canvas, box, ({ fill, draw }) => {
      for (const { color, opacity, lights = 0, region } of this.layers()) {
        if (region) {
          draw(region.canvas, 'destination-out', 1);
          continue;
        }
        fill(color, 'destination-out', opacity);
        draw(guides.shining, 'source-over', lights * HDR_GROUND);
        draw(guides.lights, 'source-over', lights);
      }
      draw(guides.unseen, 'destination-out', 1);
    });
  }

  /** Lets the pictures of all regions go; what lies on the canvas stays. */
  dispose(): void {
    this.change(NOTHING, NOTHING);
    this.canvas = null;
  }

  /** The filters that lie there from the bottom up, each over some cells with its picture; one whose picture is not there is left out. */
  private layers(): readonly (MapFilter & { readonly region: Region | null })[] {
    const regions = this.laid.regions.values();
    return this.laid.filters.flatMap(filter => {
      const region = filter.cells ? regions.next().value : null;
      return region === undefined ? [] : [{ ...filter, region }];
    });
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
