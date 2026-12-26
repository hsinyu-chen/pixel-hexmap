import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { packed, type Answer, type News, type Question } from './chunk-painter.js';
import { hexScene } from './hex-scene.js';
import { pixelWords } from './testing/picture-compare.js';
import { paintMap } from './tile-paint.js';
import type { HexMap } from './hex-map.js';

const MAP: HexMap = { cols: 5, rows: 4, cells: Array.from({ length: 20 }, (_, cell) => cell % 3), looks: ['grass', 'city', 'sea'] };

describe('the worker', () => {
  const postMessage = vi.fn<(answer: Answer | { readonly kind: 'failed'; readonly error: unknown }, options?: { readonly transfer: readonly ArrayBuffer[] }) => void>();
  const page = { postMessage, onmessage: null as ((event: { readonly data: News | Question }) => void) | null };
  const tell = (data: News | Question) => page.onmessage!({ data });

  beforeEach(async () => {
    postMessage.mockClear();
    vi.stubGlobal('self', page);
    vi.resetModules();
    await import('./worker.js');
  });

  afterEach(() => vi.unstubAllGlobals());

  it('paints a chunk of the map it was told, and gives its pixels away', () => {
    tell({ kind: 'map', version: 7, map: packed(MAP) });
    expect(postMessage).not.toHaveBeenCalled();
    tell({ kind: 'paint', spot: { level: 0, x: 0, y: 0 }, parts: ['day'] });
    const [answer, options] = postMessage.mock.calls[0];
    if (answer.kind !== 'chunk') throw new Error(answer.kind);
    const { lights, ...part } = answer.parts.get('day')!;
    const picture = part.picture!;
    expect([answer.version, picture.width, picture.height]).toEqual([7, 132, 108]);
    expect(pixelWords(picture)).toEqual(pixelWords(paintMap(hexScene(MAP))));
    expect(options!.transfer).toContain(picture.data.buffer);
    expect(options!.transfer).toContain(lights!.data.buffer);
  });

  it('says what went wrong, and goes on with the next question', () => {
    tell({ kind: 'paint', spot: { level: 0, x: 0, y: 0 }, parts: ['day'] });
    expect(postMessage.mock.calls[0][0]).toMatchObject({ kind: 'failed', error: expect.any(Error) });
    tell({ kind: 'map', version: 1, map: packed(MAP) });
    tell({ kind: 'paint', spot: { level: 0, x: 0, y: 0 }, parts: ['day'] });
    expect(postMessage.mock.calls[1][0].kind).toBe('chunk');
  });
});
