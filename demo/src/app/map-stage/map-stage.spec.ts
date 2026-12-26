import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { drawnCentre, sheetSpan, type GridSize } from 'pixel-hexmap';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MapState } from '../map-state';
import { MapStage } from './map-stage';

const SIDE = 24;
const VIEW = 300;
const SIZE = { cols: 36, rows: 22 };

describe('MapStage in a narrow window', () => {
  let fixture: ComponentFixture<MapStage>;
  let state: MapState;
  let box: HTMLElement;

  beforeEach(async () => {
    // Nothing here looks at the picture.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    fixture = TestBed.createComponent(MapStage);
    state = TestBed.inject(MapState);
    box = fixture.nativeElement.querySelector('.scroll');
    const surface = box.querySelector('.surface')!;
    const measures = (element: Element, sizes: Record<string, () => number>) => {
      for (const [key, get] of Object.entries(sizes)) Object.defineProperty(element, key, { get });
    };
    measures(box, { clientWidth: () => VIEW, clientHeight: () => VIEW, scrollWidth: () => sheetSpan(state.size()).width * SIDE, scrollHeight: () => sheetSpan(state.size()).height * SIDE });
    measures(surface, { offsetLeft: () => 0, offsetTop: () => 0, offsetWidth: () => box.scrollWidth, offsetHeight: () => box.scrollHeight });
    await fixture.whenStable();
  });

  afterEach(() => vi.restoreAllMocks());

  const show = async (cell: number, { cols, rows }: GridSize = SIZE) => {
    state.show({ cols, rows, cells: Array<number>(cols * rows).fill(0), looks: ['grass'], walked: [cell] });
    await fixture.whenStable();
  };
  /** Where `cell` of a map with `cols` columns lies in what shows, from its top left corner. */
  const placeOf = (cell: number, cols = SIZE.cols) => {
    const { x, y } = drawnCentre(cell % cols, Math.floor(cell / cols));
    return [x * SIDE - box.scrollLeft, y * SIDE - box.scrollTop].map(Math.round);
  };
  const MIDDLE = [VIEW / 2, VIEW / 2];
  /** Far from every edge, and far from the middle of the map. */
  const CELL = 14 * 36 + 8;

  /** Scrolls, and gives what tells where to. */
  const scrolledTo = (left: number, top: number) => {
    box.scrollTo(left, top);
    return () => [box.scrollLeft, box.scrollTop];
  };

  describe('in the fog', () => {
    beforeEach(async () => {
      state.fog.set(true);
      await show(CELL);
    });

    it('opens a map on where the visitor stands', () => {
      expect(placeOf(CELL)).toEqual(MIDDLE);
    });

    it.each<[string, () => unknown]>([
      ['a new one that begins in the same cell', () => show(CELL)],
      ['one that comes back', async () => {
        await show(3);
        state.undo();
      }],
      ['that of a link', () => state.open({ ...state.shared() })],
    ])('goes there from wherever they had scrolled, for %s', async (_, replace) => {
      box.scrollTo(560, 0);
      await replace();
      await fixture.whenStable();
      expect(placeOf(CELL)).toEqual(MIDDLE);
    });

    it('does so for a map of another size, and for a random one', async () => {
      await show(14 * 40 + 8, { cols: 40, rows: 25 });
      expect(placeOf(14 * 40 + 8, 40)).toEqual(MIDDLE);
      state.makeRandom({ seed: 'abcd' });
      await fixture.whenStable();
      const [x, y] = placeOf(state.here());
      expect([x > 0 && x < VIEW, y > 0 && y < VIEW]).toEqual([true, true]);
    });

    it.each<[string, (cell: number) => void]>([
      ['a step', cell => state.walk(cell)],
      ['a stroke', cell => state.paint([cell], true)],
      ['a stroke that is undone', cell => { state.paint([cell], true); state.undo(); }],
      ['a new block', () => state.copy()],
      ['another style', () => state.styleId.set('oasis')],
    ])('never moves for %s, on a cell that is cut or out of sight', async (_, act) => {
      const where = scrolledTo(12, 12);
      for (const cell of [0, 5, 12, 12 * 36, 20 * 36 + 30]) {
        act(cell);
        await fixture.whenStable();
        expect(where()).toEqual([12, 12]);
      }
    });

    it('stays where somebody zooms', async () => {
      box.scrollTo(560, 0);
      fixture.componentInstance.zoomBy(1);
      await fixture.whenStable();
      expect(placeOf(CELL)).not.toEqual(MIDDLE);
    });
  });

  it('goes to the visitor when the fog comes, and only if they do not show', async () => {
    await show(CELL);
    const where = scrolledTo(100, 200);
    state.fog.set(true);
    await fixture.whenStable();
    expect(where()).toEqual([100, 200]);
    state.fog.set(false);
    await fixture.whenStable();
    scrolledTo(560, 0);
    state.fog.set(true);
    await fixture.whenStable();
    expect(placeOf(CELL)).toEqual(MIDDLE);
  });

  it('is dragged with the right button, which paints nothing and opens no menu', () => {
    const where = scrolledTo(300, 200);
    const surface = box.querySelector<HTMLElement>('.surface')!;
    surface.setPointerCapture = () => undefined;
    const at = (type: string, clientX: number, clientY: number, buttons: number, button = -1) => surface.dispatchEvent(new PointerEvent(type, { clientX, clientY, buttons, button, pointerType: 'mouse' }));
    const cells = state.cells();
    at('pointerdown', 150, 150, 2, 2);
    at('pointermove', 100, 180, 2);
    expect(where()).toEqual([350, 170]);
    at('pointermove', 160, 140, 2);
    expect(where()).toEqual([290, 210]);
    at('pointerup', 160, 140, 0, 2);
    at('pointermove', 10, 10, 0);
    expect(where()).toEqual([290, 210]);
    expect(state.cells()).toBe(cells);
    expect(surface.dispatchEvent(new MouseEvent('contextmenu', { cancelable: true }))).toBe(false);
  });

  it('stays where it is without fog', async () => {
    const where = scrolledTo(100, 200);
    await show(3);
    expect(where()).toEqual([100, 200]);
  });
});
