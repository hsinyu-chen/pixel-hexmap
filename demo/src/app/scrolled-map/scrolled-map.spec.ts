import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { FILTERS, mapSpan, type HexMap } from 'pixel-hexmap';
import { HexView } from 'pixel-hexmap/draw';
import { mockCanvases, type CanvasPut } from 'pixel-hexmap/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eventually } from '../testing/eventually';
import { ScrolledMap } from './scrolled-map';

const MAP: HexMap = { cols: 5, rows: 4, cells: Array.from({ length: 20 }, (_, cell) => cell % 3), looks: ['grass', 'forest', 'sea'] };

describe('ScrolledMap', () => {
  let puts: CanvasPut[];
  let fixture: ComponentFixture<ScrolledMap>;
  let host: HTMLElement;

  beforeEach(async () => {
    puts = mockCanvases();
    const [width, height] = [mapSpan(MAP).width * 24, mapSpan(MAP).height * 24];
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: width, bottom: height, width, height } as DOMRect);
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1000);
    vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(1000);
    fixture = TestBed.createComponent(ScrolledMap);
    host = fixture.nativeElement as HTMLElement;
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

  it('gives its view back when it goes', () => {
    const disposed = vi.spyOn(HexView.prototype, 'dispose');
    fixture.destroy();
    expect(disposed).toHaveBeenCalledOnce();
    expect(canvases()).toEqual([]);
  });
});
