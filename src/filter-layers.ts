import { resized } from './canvases.js';
import type { PixelBox } from './hex-scene.js';
import type { GuideCanvases, MapCanvases } from './map-canvases.js';
import type { MapFilter, PartFilter } from './map-filter.js';
import { LIGHT_CLEARS } from './tile-lights.js';

/** A filter as it is laid: one over some cells has their picture. */
export interface FilterLayer extends Omit<MapFilter, 'cells'> {
  readonly region: HTMLCanvasElement | null;
}

/** `filters` with `regions`, the pictures of those over some cells in their order; one whose picture is not there is left out. */
export function layersOf(filters: readonly (MapFilter | PartFilter)[], regions: readonly HTMLCanvasElement[]): readonly FilterLayer[] {
  const pictures = regions.values();
  return filters.flatMap(filter => {
    const region = filter.cells ? pictures.next().value : null;
    return region === undefined ? [] : [{ ...filter, region }];
  });
}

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

/** Lays `layers`, the first at the bottom, over `map` on a `canvas` as large, in `box` alone or everywhere. */
export function layFilters(canvas: HTMLCanvasElement, { picture, guides }: MapCanvases, layers: readonly FilterLayer[], box?: PixelBox): void {
  resized(canvas, picture);
  composed(canvas, box, ({ fill, draw }) => {
    for (const { color, opacity, lights = 0, region } of layers) {
      if (region) {
        draw(region, 'source-over', 1);
        continue;
      }
      fill(color, 'source-over', opacity);
      draw(guides.shining, 'destination-out', lights);
      for (let i = 0; i < LIGHT_CLEARS; i++) draw(guides.lights, 'destination-out', lights);
      draw(guides.lights, 'source-over', lights);
    }
    if (layers.length === 0) return;
    draw(guides.unseen, 'source-atop', 1);
    // Where nothing of the map is painted yet nothing lies over it.
    draw(picture, 'destination-in', 1);
  });
}

/** Lays on `canvas`, in `box` alone or everywhere, what shines through `layers` in its own colours, as much of it as those over it and the dark leave. */
export function layLights(canvas: HTMLCanvasElement, guides: GuideCanvases, layers: readonly FilterLayer[], box?: PixelBox): void {
  composed(canvas, box, ({ fill, draw }) => {
    for (const { color, opacity, lights = 0, region } of layers) {
      if (region) {
        draw(region, 'destination-out', 1);
        continue;
      }
      fill(color, 'destination-out', opacity);
      draw(guides.shining, 'source-over', lights * HDR_GROUND);
      draw(guides.lights, 'source-over', lights);
    }
    draw(guides.unseen, 'destination-out', 1);
  });
}
