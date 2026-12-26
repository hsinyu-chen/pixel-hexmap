import { FILTERS, type HexMap } from 'pixel-hexmap';
import { HexCanvas, hexScene, paintMap } from 'pixel-hexmap/draw';
import { firstDifference, joinedPicture, mockCanvases } from 'pixel-hexmap/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pngOf } from './map-png';

const MAP: HexMap = { cols: 5, rows: 4, cells: Array.from({ length: 20 }, (_, cell) => cell % 3), looks: ['grass', 'forest', 'sea'] };

describe('pngOf', () => {
  afterEach(() => vi.restoreAllMocks());

  it('has the whole map with its filters over it, and gives its painter back', async () => {
    const puts = mockCanvases();
    const disposed = vi.spyOn(HexCanvas.prototype, 'dispose');
    const files: HTMLCanvasElement[] = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, take) {
      files.push(this);
      take(new Blob(['png']));
    });
    expect(await (await pngOf(document, MAP, [null, FILTERS.night]))?.text()).toBe('png');
    expect(disposed).toHaveBeenCalledOnce();
    const [canvas] = files;
    const drawn = puts.filter(put => put.canvas === canvas);
    const map = paintMap(hexScene(MAP));
    expect(firstDifference(joinedPicture(canvas, drawn.slice(0, -1)), map)).toBeNull();
    expect(firstDifference(joinedPicture(canvas, drawn), map)).not.toBeNull();
  });
});
