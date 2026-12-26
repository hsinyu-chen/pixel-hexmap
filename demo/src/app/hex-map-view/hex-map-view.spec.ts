import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { FILTERS, type HexMap } from 'pixel-hexmap';
import { HexCanvas, hexScene, paintMap } from 'pixel-hexmap/draw';
import { firstDifference, joinedPicture, mockCanvases, type CanvasPut } from 'pixel-hexmap/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KeptPictures } from '../kept-pictures';
import { HexMapView } from './hex-map-view';

const MAP: HexMap = { cols: 5, rows: 4, cells: Array.from({ length: 20 }, (_, cell) => cell % 3), looks: ['grass', 'forest', 'sea'] };
const GOTHIC: HexMap = { ...MAP, style: 'gothic' };
const painted = (cell: number, map = MAP): HexMap => ({ ...map, cells: Array.from(map.cells, (look, at) => (at === cell ? 1 : look)) });

describe('HexMapView', () => {
  let puts: CanvasPut[];

  beforeEach(() => {
    puts = mockCanvases();
  });

  afterEach(() => vi.restoreAllMocks());

  const canvasOf = (view: ComponentFixture<HexMapView>) => (view.nativeElement as HTMLElement).querySelector('canvas')!;
  const putsOn = (view: ComponentFixture<HexMapView>) => puts.filter(put => put.canvas === canvasOf(view));

  /** Shows a map in a view, in a new one without it, and waits until all of it is painted. */
  async function show(map: HexMap, view = TestBed.createComponent(HexMapView)): Promise<ComponentFixture<HexMapView>> {
    view.componentRef.setInput('map', map);
    await view.whenStable();
    const expected = paintMap(hexScene(map));
    await vi.waitFor(() => expect(firstDifference(joinedPicture(canvasOf(view), putsOn(view)), expected)).toBeNull(), { timeout: 5000 });
    // The last piece shows a turn of the page before the painting ends.
    await new Promise(resolve => setTimeout(resolve, 20));
    return view;
  }

  /** How many pictures were kept while `act` ran. */
  async function keptBy(act: () => Promise<unknown>): Promise<number> {
    const kept = vi.spyOn(TestBed.inject(KeptPictures), 'keep').mockClear();
    await act();
    return kept.mock.calls.length;
  }

  it('shows a map that another view showed in one go', async () => {
    (await show(MAP)).destroy();
    const again = await show(MAP);
    expect(putsOn(again)).toHaveLength(1);
    await show(painted(0), again);
    expect(putsOn(again)[1].width * putsOn(again)[1].height).toBeLessThan(canvasOf(again).width * canvasOf(again).height);
  });

  it('gives its painter back when it goes, once the picture is kept', async () => {
    const view = await show(MAP);
    const [kept, disposed] = [vi.spyOn(HexCanvas.prototype, 'snapshot'), vi.spyOn(HexCanvas.prototype, 'dispose')];
    view.destroy();
    expect(kept.mock.results.map(({ type }) => type)).toEqual(['return']);
    expect(disposed).toHaveBeenCalledOnce();
    expect(kept.mock.invocationCallOrder[0]).toBeLessThan(disposed.mock.invocationCallOrder[0]);
  });

  it('gives the painter of a PNG file back as well', async () => {
    const view = await show(MAP);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(done => done(null));
    const disposed = vi.spyOn(HexCanvas.prototype, 'dispose');
    await view.componentInstance.png();
    expect(disposed).toHaveBeenCalledOnce();
  });

  it('paints the water anew after each change of the map, and has none over a map without water', async () => {
    const view = TestBed.createComponent(HexMapView);
    view.componentRef.setInput('waterMoves', true);
    const waves = () => [...(view.nativeElement as HTMLElement).querySelectorAll<HTMLCanvasElement>('.wave')];
    const flows = () => vi.waitFor(() => {
      view.detectChanges();
      expect(waves().map(({ className, width }) => /wave-\d/.test(className) && width > 0)).toEqual([true, true, true]);
    }, { timeout: 5000 });
    await show(MAP, view);
    await flows();
    const before = puts.length;
    await show(painted(0), view);
    await flows();
    expect(waves().every(wave => puts.slice(before).some(put => put.canvas === wave))).toBe(true);
    await show({ ...MAP, looks: ['grass', 'forest', 'hills'] }, view);
    view.detectChanges();
    expect(waves()).toEqual([]);
  });

  it('comes back in one go to the style it had', async () => {
    const view = await show(MAP);
    await show(GOTHIC, view);
    const count = putsOn(view).length;
    await show(MAP, view);
    expect(putsOn(view)).toHaveLength(count + 1);
  });

  it('lays the filters over the map and its water, and takes them away again without painting it anew', async () => {
    const view = TestBed.createComponent(HexMapView);
    const filters = [FILTERS.night, { ...FILTERS.remembered, cells: [0, 1] }];
    view.componentRef.setInput('filters', filters);
    await show(MAP, view);
    const canvases = [...(view.nativeElement as HTMLElement).querySelectorAll('canvas')];
    const over = canvases[canvases.length - 1];
    const overMap = () => joinedPicture(over, puts.filter(put => put.canvas === over));
    await vi.waitFor(() => expect(overMap().data.some(value => value > 0)).toBe(true));
    const count = putsOn(view).length;
    view.componentRef.setInput('filters', [null]);
    await view.whenStable();
    expect(overMap().data.some(value => value > 0)).toBe(false);
    expect(putsOn(view)).toHaveLength(count);
  });

  it('keeps no picture for each step of somebody who paints, only the last one', async () => {
    const view = await show(MAP);
    expect(await keptBy(async () => {
      for (const cell of [0, 2, 3]) await show(painted(cell), view);
    })).toBe(0);
    expect(await keptBy(() => show({ ...painted(3), gridLines: true }, view))).toBe(1);
  });

  it('keeps no picture that is only half painted', async () => {
    const view = TestBed.createComponent(HexMapView);
    expect(await keptBy(async () => {
      view.componentRef.setInput('map', MAP);
      view.detectChanges();
      view.componentRef.setInput('map', GOTHIC);
      view.detectChanges();
      view.destroy();
      await new Promise(resolve => setTimeout(resolve, 50));
    })).toBe(0);
  });

  it('goes on to the next style while the sea of one takes on its colours of the night, and can go then', async () => {
    const neon: HexMap = { cols: 14, rows: 10, cells: Array<number>(140).fill(0), looks: ['sea'], style: 'cyberpunk' };
    const view = TestBed.createComponent(HexMapView);
    const beginNight = async () => {
      view.componentRef.setInput('filters', [FILTERS.dawn]);
      await show(neon, view);
      let now = performance.now();
      const clock = vi.spyOn(performance, 'now').mockImplementation(() => now += 30);
      const count = putsOn(view).length;
      view.componentRef.setInput('filters', [FILTERS.night]);
      view.detectChanges();
      await vi.waitFor(() => expect(putsOn(view).length).toBeGreaterThan(count), { timeout: 5000, interval: 1 });
      return clock;
    };
    const clock = await beginNight();
    view.componentRef.setInput('map', { ...neon, style: 'gothic' });
    view.detectChanges();
    clock.mockRestore();
    await show({ ...neon, style: 'gothic' }, view);

    await beginNight();
    const disposed = vi.spyOn(HexCanvas.prototype, 'dispose');
    view.destroy();
    expect(disposed).toHaveBeenCalledOnce();
  });

  it('leaves the canvas and the water alone for a map with the same picture', async () => {
    const view = await show(MAP);
    const count = puts.length;
    view.componentRef.setInput('map', { ...MAP, looks: [...MAP.looks, 'mountain'] });
    await view.whenStable();
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(puts).toHaveLength(count);
  });
});
