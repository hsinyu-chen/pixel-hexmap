import type { HexMap, MapFilter } from 'pixel-hexmap';
import { HexCanvas, hexScene } from 'pixel-hexmap/draw';

/** The whole picture of `map` with `filters` over it as a PNG file, made with canvases of `document`; null where the browser cannot. */
export async function pngOf(document: Document, map: HexMap, filters: readonly (MapFilter | null)[]): Promise<Blob | null> {
  const [canvas, over] = [document.createElement('canvas'), document.createElement('canvas')];
  const painter = new HexCanvas(canvas);
  try {
    await painter.setFilters(over, filters);
    await painter.show(hexScene(map));
  } finally {
    painter.dispose();
  }
  canvas.getContext('2d')?.drawImage(over, 0, 0);
  return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
}
