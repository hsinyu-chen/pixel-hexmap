import { TestBed, type ComponentFixture } from '@angular/core/testing';
import axe from 'axe-core';
import { drawnCentre, sheetSpan } from 'pixel-hexmap';
import { fakeCanvas, type CanvasPut } from 'pixel-hexmap/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './app';
import { MapState } from './map-state';
import { packed } from './share';

describe('App', () => {
  let puts: CanvasPut[];
  let fixture: ComponentFixture<App>;
  let host: HTMLElement;
  let state: MapState;

  beforeEach(async () => {
    puts = fakeCanvas();
    fixture = TestBed.createComponent(App);
    host = fixture.nativeElement as HTMLElement;
    document.body.append(host);
    state = TestBed.inject(MapState);
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture.destroy();
    location.hash = '';
    vi.restoreAllMocks();
  });

  const all = <T extends HTMLElement>(selector: string, text = '') => [...host.querySelectorAll<T>(selector)].filter(({ textContent }) => textContent.trim().startsWith(text));
  async function click(selector: string, text = ''): Promise<void> {
    all(selector, text)[0].click();
    await fixture.whenStable();
  }
  const surface = () => host.querySelector<HTMLElement>('.surface')!;

  it.each(['Style', 'Paint', 'Your look'])('has nothing axe finds, with %s open', async tab => {
    await click('[role=tab]', tab);
    await click('.toggle input');
    // Without a layout nothing can be said of colours.
    const { violations } = await axe.run(host, { rules: { 'color-contrast': { enabled: false } } });
    expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0].html}`)).toEqual([]);
  });

  it('paints the map', async () => {
    const canvas = surface().querySelector('canvas')!;
    await vi.waitFor(() => expect(puts.some(put => put.canvas === canvas)).toBe(true), { timeout: 4000 });
  });

  it('paints where the pointer goes, without a gap, and takes the whole stroke back', async () => {
    const span = sheetSpan(state.size());
    vi.spyOn(surface(), 'getBoundingClientRect').mockReturnValue({ left: 10, top: 20, width: span.width * 10, height: span.height * 10 } as DOMRect);
    surface().setPointerCapture = () => undefined;
    const at = (type: string, col: number, row: number, { pointerType = 'mouse', buttons = 1 } = {}) => {
      const { x, y } = drawnCentre(col, row);
      surface().dispatchEvent(new PointerEvent(type, { clientX: 10 + x * 10, clientY: 20 + y * 10, button: 0, buttons, pointerType }));
    };
    const before = state.cells();
    state.take('void');
    const painted = () => state.cells().flatMap((look, cell) => (look !== before[cell] ? [cell] : []));
    at('pointerdown', 3, 0);
    at('pointermove', 9, 0);
    at('pointerup', 9, 0);
    at('pointermove', 20, 0, { buttons: 0 });
    expect(painted()).toEqual([3, 4, 5, 6, 7, 8, 9]);
    await fixture.whenStable();
    await click('.bar button', 'Undo');
    expect(painted()).toEqual([]);

    at('pointerdown', 5, 0, { pointerType: 'touch' });
    expect(painted()).toEqual([]);
    at('click', 5, 0);
    expect(painted()).toEqual([5]);
    state.undo();

    at('pointerdown', 3, 0);
    at('pointermove', 4, 0, { buttons: 2 });
    at('pointermove', 9, 0, { buttons: 2 });
    expect(painted()).toEqual([3]);
  });

  it('goes over the map with the arrow keys and says where it is', async () => {
    const press = async (key: string) => {
      surface().dispatchEvent(new KeyboardEvent('keydown', { key }));
      await fixture.whenStable();
    };
    await press('ArrowRight');
    const told = () => host.querySelector('app-map-stage .told')!.textContent;
    const { cols } = state.size();
    const here = state.here();
    expect(told()).toContain(`Column ${here % cols + 2}, row ${Math.floor(here / cols) + 1}: `);
    state.take('swamp');
    await press('Enter');
    expect(told()).toContain('swamp');
  });

  it('moves between the tabs with the arrow keys', async () => {
    const selected = () => host.querySelector('[role=tab][aria-selected=true]')!.textContent;
    all('[role=tab]', 'Style')[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    await fixture.whenStable();
    expect(selected()).toBe('Your look');
  });

  it('tells what is wrong in the recipe', async () => {
    await click('[role=tab]', 'Your look');
    const text = host.querySelector('textarea')!;
    text.value = '{"ground": {"base": "#123456"}, "props": [{"part": "rock", "amount": 80}]}';
    text.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(all('.problems li')[0].textContent.replace(/\s+/g, ' ').trim()).toBe('props.0.amount amount is from 1 to 9; 9 is taken.');
  });

  it('changes every cell of a kind by its settings', async () => {
    await click('[role=tab]', 'Paint');
    await click('.brushes input[value=forest]');
    await click('app-choice input[value=dense]');
    expect(state.changes()).toEqual({ forest: { density: 'dense' } });
    await click('.settings button', 'Reset');
    expect(state.lookOf('forest')).toEqual({ kind: 'forest' });
  });

  it('makes a link to the page as it was opened, its file named', async () => {
    history.replaceState(null, '', '/some/index.html?a=1');
    await click('.top .main');
    await vi.waitFor(() => expect(location.href).toContain('/some/index.html?a=1#map='));
    history.replaceState(null, '', '/');
  });

  it('opens the map of a link, and says so when it cannot', async () => {
    const shared = { ...state.shared(), style: 'oasis' as const };
    location.hash = `map=${await packed(shared)}`;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await vi.waitFor(() => expect(state.styleId()).toBe('oasis'));
    location.hash = 'map=xyz';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await vi.waitFor(async () => {
      await fixture.whenStable();
      expect(host.querySelector('[role=status]')!.textContent).toContain('could not be read');
    });
  });
});
