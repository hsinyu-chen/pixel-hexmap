import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { FILTERS, mapSpan, type HexMap, type MapPart } from 'pixel-hexmap';
import { HexView } from 'pixel-hexmap/draw';
import { mockCanvases, type CanvasPut } from 'pixel-hexmap/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eventually } from '../testing/eventually';
import { ScrolledMap, type GrowingMap } from './scrolled-map';

const MAP: HexMap = { cols: 5, rows: 4, cells: Array.from({ length: 20 }, (_, cell) => cell % 3), looks: ['grass', 'forest', 'sea'] };

describe('ScrolledMap', () => {
  let puts: CanvasPut[];
  let fixture: ComponentFixture<ScrolledMap>;
  let host: HTMLElement;
  let told: unknown[];

  beforeEach(async () => {
    puts = mockCanvases();
    const [width, height] = [mapSpan(MAP).width * 24, mapSpan(MAP).height * 24];
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: width, bottom: height, width, height } as DOMRect);
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1000);
    vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(1000);
    fixture = TestBed.createComponent(ScrolledMap);
    host = fixture.nativeElement as HTMLElement;
    told = [];
    fixture.componentInstance.work.subscribe(work => told.push(work));
    fixture.componentRef.setInput('map', MAP);
    await fixture.whenStable();
  });

  afterEach(() => vi.restoreAllMocks());

  const canvases = () => [...host.querySelectorAll('canvas')];

  it('paints the map, and lays the filters over it', async () => {
    await eventually(() => expect(puts.some(({ canvas }) => canvases().includes(canvas as HTMLCanvasElement))).toBe(true));
    const seen = () => canvases().filter(({ width }) => width > 0).length;
    const before = seen();
    fixture.componentRef.setInput('filters', [null, FILTERS.night]);
    await fixture.whenStable();
    await eventually(() => expect(seen()).toBeGreaterThan(before));
  });

  it('says so when the map cannot be painted, until one can', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fixture.componentRef.setInput('map', { ...MAP, cells: [0] });
    await eventually(() => {
      fixture.detectChanges();
      expect(host.querySelector('p')).not.toBeNull();
    });
    fixture.componentRef.setInput('map', { ...MAP });
    await eventually(() => {
      fixture.detectChanges();
      expect(host.querySelector('p')).toBeNull();
    });
  });

  it('tells that it paints the map, and once all of it is there', () => eventually(() => expect(told).toEqual(['painting', null])));

  it('tells once something of a map shows, and that it could not be painted', async () => {
    const shown = vi.fn();
    fixture.componentInstance.shown.subscribe(shown);
    const next = { ...MAP };
    fixture.componentRef.setInput('map', next);
    await eventually(() => expect(shown).toHaveBeenCalledWith(next));
    vi.spyOn(console, 'error').mockReturnValue();
    const wrong = { ...MAP, cells: [0] };
    fixture.componentRef.setInput('map', wrong);
    await eventually(() => expect(shown).toHaveBeenLastCalledWith(wrong));
  });

  it('paints again what of a map in levels is better, for as long as that is the one', async () => {
    const renewed = vi.spyOn(HexView.prototype, 'renew');
    const listeners = new Set<(part: MapPart) => void>();
    const { cols, rows, looks, cells } = MAP;
    const growing: GrowingMap = {
      levels: [{ cols, rows, looks, cellsIn: () => Promise.resolve(cells) }],
      onBetter: listener => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
    fixture.componentRef.setInput('map', growing);
    await fixture.whenStable();
    const part = { west: 0, north: 0, cols, rows };
    for (const listener of listeners) listener(part);
    expect(renewed.mock.calls).toEqual([[part]]);
    fixture.componentRef.setInput('map', MAP);
    await fixture.whenStable();
    expect(listeners.size).toBe(0);
  });

  it('gives its view back when it goes', () => {
    const disposed = vi.spyOn(HexView.prototype, 'dispose');
    fixture.destroy();
    expect(disposed).toHaveBeenCalledOnce();
    expect(canvases()).toEqual([]);
  });
});
