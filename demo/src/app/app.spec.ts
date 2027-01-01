import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import axe from 'axe-core';
import { FILTERS, TERRAIN_KINDS, centerOf, mapSpan, type TerrainKind } from 'pixel-hexmap';
import { HexView } from 'pixel-hexmap/draw';
import { mockCanvases } from 'pixel-hexmap/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { firePointer, fireWheel, type PointerAt } from '../../../src/testing/fake-gestures';
import { App } from './app';
import { MOST_ADDED } from './blocks';
import { Day } from './day';
import { HexMapView } from './hex-map-view/hex-map-view';
import { MapState } from './map-state';
import { crewHere, SMALL_COUNTRY } from './near-map/near-page';
import { NEAR_CREW } from './near-map/near-maps';
import { FRESH_SEED } from './random-map';
import { READY_MAPS } from './ready-maps';
import { packed, unpacked } from './share';
import { eventually } from './testing/eventually';

describe('App', () => {
  let fixture: ComponentFixture<App>;
  let host: HTMLElement;
  let state: MapState;
  let crew: ReturnType<typeof crewHere>;

  beforeEach(async () => {
    mockCanvases();
    crew = crewHere();
    await visit();
  });

  /** Opens the page as somebody does who comes to it. */
  async function visit(): Promise<void> {
    let drawn = 0;
    TestBed.configureTestingModule({ providers: [{ provide: FRESH_SEED, useValue: () => `seed${++drawn}` }, { provide: NEAR_CREW, useValue: crew }] });
    fixture = TestBed.createComponent(App);
    host = fixture.nativeElement as HTMLElement;
    document.body.append(host);
    state = TestBed.inject(MapState);
    await fixture.whenStable();
  }

  /** Has every map show at once: without a layout nothing of one is in sight. */
  const showAtOnce = () => vi.spyOn(HexView.prototype, 'show').mockImplementation((_, { onFirst } = {}) => {
    onFirst?.();
    return Promise.resolve(true);
  });

  /** Closes the page and opens it at the link that ends with `map`. */
  const visitLink = (map: string) => visitAt(`map=${map}`);

  async function visitAt(hash: string): Promise<void> {
    fixture.destroy();
    TestBed.resetTestingModule();
    // The event of the new address is not for the page that opens at it.
    const changed = new Promise(resolve => window.addEventListener('hashchange', resolve, { once: true }));
    location.hash = hash;
    await changed;
    await visit();
  }

  afterEach(() => {
    fixture.destroy();
    location.hash = '';
    localStorage.clear();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const all = <T extends HTMLElement>(selector: string, text = '') => [...host.querySelectorAll<T>(selector)].filter(({ textContent }) => textContent.trim().startsWith(text));
  async function click(selector: string, text = ''): Promise<void> {
    all(selector, text)[0].click();
    await fixture.whenStable();
  }
  const surface = () => host.querySelector<HTMLElement>('.surface')!;
  const placeOf = (kind: TerrainKind) => TERRAIN_KINDS.indexOf(kind);
  const names = () => all('.blocks .name').map(({ textContent }) => textContent);
  /** Opens one of the ready-made maps, by its name. */
  async function open(name: string): Promise<void> {
    await click('[role=tab]', 'Gallery');
    await click('article button', `Open “${name}”`);
    await eventually(() => expect(state.isMaking()).toBe(false));
    await fixture.whenStable();
  }
  const status = () => host.querySelector('[role=status]')!.textContent;

  it.each([
    ['English', 'Paint'], ['English', 'Map'], ['English', 'Gallery'], ['English', 'Style'], ['English', 'Recipe'], ['English', 'Inside'],
    ['中文', '畫地圖'], ['中文', '新地圖'], ['中文', '現成地圖'], ['中文', '風格'], ['中文', '配方'], ['中文', '室內'],
  ])('has nothing axe finds in %s, with %s open', async (language, tab) => {
    if (language === '中文') await click('nav button', language);
    state.copy();
    if (language === '中文') state.copyAsRecipe();
    await click('[role=tab]', tab);
    await click('.toggle input');
    // Without a layout nothing can be said of colours.
    const { violations } = await axe.run(host, { rules: { 'color-contrast': { enabled: false } } });
    expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0].html}`)).toEqual([]);
  });

  it('offers HDR lights where they work, with a warning beside them for as long as they are on', async () => {
    const box = () => host.querySelector<HTMLInputElement>('app-hdr-switch input');
    expect(box()).toBeNull();
    const hdrScreen = Object.assign(new EventTarget(), { matches: true });
    const { matchMedia } = window;
    vi.spyOn(window, 'matchMedia').mockImplementation(query => (query.includes('dynamic-range') ? hdrScreen as unknown as MediaQueryList : matchMedia.call(window, query)));
    const lit = vi.spyOn(HexView.prototype, 'setHdrLights').mockResolvedValue(false);
    const again = async () => {
      fixture.destroy();
      TestBed.resetTestingModule();
      await visit();
      await fixture.whenStable();
    };
    await again();
    expect(lit).toHaveBeenCalledWith(true);
    expect(box()).toBeNull();
    lit.mockResolvedValue(true);
    await again();
    const warning = () => host.querySelector<HTMLElement>('app-hdr-switch p')!;
    expect([box()!.checked, warning().hidden, warning().textContent.includes('OLED')]).toEqual([true, false, true]);
    const { violations } = await axe.run(host, { rules: { 'color-contrast': { enabled: false } } });
    expect(violations.map(({ id }) => id)).toEqual([]);
    box()!.click();
    await fixture.whenStable();
    expect([box()!.checked, warning().hidden]).toEqual([false, true]);
    expect(lit).toHaveBeenLastCalledWith(false);
    hdrScreen.matches = false;
    hdrScreen.dispatchEvent(Object.assign(new Event('change'), { matches: false }));
    await fixture.whenStable();
    expect(box()).toBeNull();
  });

  it('has the time of day that is chosen', async () => {
    await click('.bar input[value=night]');
    expect(TestBed.inject(Day).filter()).toEqual(FILTERS.night);
    expect([...host.querySelectorAll<HTMLInputElement>('.bar input[type=radio]:checked')].map(({ value }) => value)).toEqual(['night']);
  });

  it('has its water move until that is turned off', async () => {
    const moved = vi.spyOn(HexView.prototype, 'moveWater');
    const water = all<HTMLLabelElement>('.toggle', 'Moving water')[0].querySelector('input')!;
    for (const isMoving of [false, true]) {
      water.click();
      await fixture.whenStable();
      expect(moved).toHaveBeenLastCalledWith(isMoving);
    }
  });

  it('says that the water stands still for as long as the system asks for less motion', async () => {
    const less = Object.assign(new EventTarget(), { matches: true });
    const { matchMedia } = window;
    vi.spyOn(window, 'matchMedia').mockImplementation(query => (query.includes('reduced-motion') ? less as unknown as MediaQueryList : matchMedia.call(window, query)));
    fixture.destroy();
    TestBed.resetTestingModule();
    await visit();
    const water = () => all<HTMLLabelElement>('.toggle', 'Moving water')[0].querySelector('input')!;
    expect([water().disabled, water().checked]).toEqual([true, false]);
    less.dispatchEvent(Object.assign(new Event('change'), { matches: false }));
    await fixture.whenStable();
    expect([water().disabled, water().checked]).toEqual([false, true]);
  });

  it('covers the map while a very large one is being made, and leaves it alone until then', async () => {
    showAtOnce();
    state.another();
    await fixture.whenStable();
    vi.stubGlobal('Worker', class {
      postMessage() { /* It is still at it. */ }
      terminate() { /* Nobody waits for it. */ }
    });
    const [scroll, making] = [host.querySelector<HTMLElement>('.scroll')!, () => host.querySelector('.making')?.textContent];
    await click('app-map-maker label', '1000 × 1000');
    expect([scroll.inert, making()]).toEqual([true, expect.stringContaining('Making the map')]);
    expect((await axe.run(host)).violations).toEqual([]);
    await click('app-map-maker label', '36 × 22');
    expect([scroll.inert, making()]).toEqual([false, undefined]);
    vi.unstubAllGlobals();
  });

  it('paints the map with the filters of the hour', async () => {
    const [shown, filtered] = [vi.spyOn(HexView.prototype, 'show'), vi.spyOn(HexView.prototype, 'setFilters')];
    await click('.bar input[value=night]');
    expect(filtered).toHaveBeenLastCalledWith(state.filters());
    expect(state.filters()).toContain(FILTERS.night);
    state.another();
    await fixture.whenStable();
    expect(shown).toHaveBeenLastCalledWith(state.map(), expect.anything());
  });

  describe('with a mouse and fingers', () => {
    const scroll = () => host.querySelector<HTMLElement>('.scroll')!;
    const span = () => mapSpan(state.size());
    /** The width of the map as the page sets it, which starts at 10, 20 of the window but for what is scrolled. */
    const width = () => parseFloat(surface().style.width);
    let scrolled: { x: number; y: number };

    beforeEach(() => {
      scrolled = { x: 0, y: 0 };
      vi.spyOn(surface(), 'getBoundingClientRect').mockImplementation(() => ({ left: 10 - scrolled.x, top: 20 - scrolled.y, width: width(), height: parseFloat(surface().style.height) }) as DOMRect);
      vi.spyOn(scroll(), 'scrollBy').mockImplementation(((x: number, y: number) => {
        scrolled = { x: scrolled.x + x, y: scrolled.y + y };
      }) as never);
      scroll().setPointerCapture = () => undefined;
      hasLessMotion(true);
    });

    /** Without it the map glides from one size to the next. */
    const hasLessMotion = (matches: boolean) => vi.spyOn(window, 'matchMedia').mockReturnValue({ matches } as MediaQueryList);

    /** Where in the window the centre of a cell is. */
    function centerOn(col: number, row: number): { x: number; y: number } {
      const { x, y } = centerOf(state.size(), row * state.size().cols + col);
      return { x: 10 - scrolled.x + x / span().width * width(), y: 20 - scrolled.y + y / span().width * width() };
    }
    const fire = (type: string, col: number, row: number, more: Partial<PointerAt> = {}) => firePointer(surface(), type, { ...centerOn(col, row), type: 'mouse', ...more });
    const frame = async () => {
      await new Promise(resolve => requestAnimationFrame(resolve));
      await fixture.whenStable();
    };
    const tap = (col: number, row: number) => {
      const { x: clientX, y: clientY } = centerOn(col, row);
      surface().dispatchEvent(new MouseEvent('click', { bubbles: true, clientX, clientY, detail: 1 }));
    };

    it('paints where the pointer goes, without a gap, and takes the whole stroke back', async () => {
      const before = state.cells();
      state.take(placeOf('void'));
      const painted = () => state.cells().flatMap((place, cell) => (place !== before[cell] ? [cell] : []));
      fire('pointerdown', 3, 0);
      await frame();
      fire('pointermove', 9, 0);
      fire('pointerup', 9, 0);
      fire('pointermove', 20, 0, { buttons: 0 });
      expect(painted()).toEqual([3, 4, 5, 6, 7, 8, 9]);
      await fixture.whenStable();
      await click('.bar button', 'Undo');
      expect(painted()).toEqual([]);

      fire('pointerdown', 5, 0, { type: 'touch' });
      await frame();
      expect(painted()).toEqual([]);
      fire('pointerup', 5, 0, { type: 'touch' });
      tap(5, 0);
      expect(painted()).toEqual([5]);
      state.undo();

      fire('pointerdown', 3, 0);
      fire('pointermove', 4, 0, { buttons: 2 });
      fire('pointermove', 9, 0, { buttons: 2 });
      expect(painted()).toEqual([3]);
    });

    it('goes where somebody who explores presses, and no farther', () => {
      state.tool.set('explore');
      fire('pointerdown', 3, 1);
      fire('pointermove', 9, 1);
      fire('pointerup', 9, 1);
      expect(state.here()).toBe(state.size().cols + 3);
    });

    it.each([['right', 2, 2], ['middle', 1, 4]])('is dragged with the %s button, and paints nothing', async (_name, button, buttons) => {
      const [before, from] = [state.cells(), scrolled];
      fire('pointerdown', 9, 9, { button, buttons });
      fire('pointermove', 9, 9, { button: -1, buttons: 0 });
      await fixture.whenStable();
      expect(surface().classList).not.toContain('held');
      fire('pointerdown', 9, 9, { button, buttons });
      await fixture.whenStable();
      expect(surface().classList).toContain('held');
      expect(surface().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))).toBe(false);
      const { x, y } = centerOn(9, 9);
      firePointer(surface(), 'pointermove', { x: x - 30, y: y - 20, type: 'mouse', button: -1, buttons });
      await frame();
      firePointer(surface(), 'pointerup', { x: x - 30, y: y - 20, type: 'mouse', button, buttons: 0 });
      await fixture.whenStable();
      expect(scrolled).toEqual({ x: from.x + 30, y: from.y + 20 });
      expect(surface().classList).not.toContain('held');
      expect(state.cells()).toBe(before);
    });

    it('is as large as the wheel and the buttons say, and keeps what is under the cursor there', async () => {
      const sides = async (turn: () => unknown, times: number) => {
        const seen = [];
        for (let i = 0; i < times; i++) {
          await turn();
          await frame();
          seen.push(width() / span().width);
        }
        return seen;
      };
      const at = centerOn(12, 7);
      const wheel = (deltaY: number) => () => fireWheel(surface(), { clientX: at.x, clientY: at.y, deltaY });
      expect(await sides(wheel(-100), 3)).toEqual([72, 96, 96]);
      expect(centerOn(12, 7).x).toBeCloseTo(at.x);
      expect(centerOn(12, 7).y).toBeCloseTo(at.y);
      expect(await sides(wheel(100), 8)).toEqual([72, 48, 24, 12, 6, 4, 2, 2]);
      expect(centerOn(12, 7).x).toBeCloseTo(at.x);
      expect(await sides(() => click('.bar button[aria-label="Zoom in"]'), 2)).toEqual([4, 6]);
    });

    it('glides to another size with what is under the cursor staying there, and goes on from there with the next turn of the wheel', async () => {
      hasLessMotion(false);
      // On a busy computer a whole glide can go by between two frames.
      vi.useFakeTimers({ toFake: ['performance', 'requestAnimationFrame', 'cancelAnimationFrame'] });
      const at = centerOn(12, 7);
      const seen = [width() / span().width];
      const turn = () => fireWheel(surface(), { clientX: at.x, clientY: at.y, deltaY: 100 });
      const pass = async () => {
        vi.advanceTimersByTime(20);
        await fixture.whenStable();
      };
      turn();
      await pass();
      turn();
      for (let i = 0; i < 50 && seen[seen.length - 1] !== 12; i++) {
        await pass();
        seen.push(width() / span().width);
        expect(centerOn(12, 7).x).toBeCloseTo(at.x);
      }
      expect(seen[seen.length - 1]).toBe(12);
      expect(seen).toEqual([...seen].sort((a, b) => b - a));
      expect(seen.some(side => side < 48 && side > 12)).toBe(true);
    });

    it('is no smaller than the window needs to show all of it, but for the sizes that tell the pictures', async () => {
      vi.spyOn(scroll(), 'clientWidth', 'get').mockReturnValue(1000);
      vi.spyOn(scroll(), 'clientHeight', 'get').mockReturnValue(700);
      const least = async () => {
        for (let i = 0; i < 9; i++) await click('.bar button[aria-label="Zoom out"]');
        return width() / span().width;
      };
      expect(await least()).toBe(12);
      state.makeRandom({ size: '300 × 300' });
      await fixture.whenStable();
      expect(await least()).toBe(2);
    });

    it('goes with two fingers, and stops at the nearest size once they let go', async () => {
      const [a, b] = [centerOn(4, 4), centerOn(8, 4)];
      const middle = centerOn(6, 4);
      const finger = (type: string, id: number, { x, y }: { x: number; y: number }) => firePointer(surface(), type, { id, x, y });
      finger('pointerdown', 1, a);
      finger('pointerdown', 2, b);
      finger('pointermove', 1, { x: a.x + 25, y: a.y });
      finger('pointermove', 2, { x: b.x - 25, y: b.y });
      await frame();
      const between = width() / span().width;
      expect(between).toBeGreaterThan(24);
      expect(between).toBeLessThan(48);
      expect(centerOn(6, 4).x).toBeCloseTo(middle.x);
      finger('pointerup', 2, b);
      finger('pointerup', 1, a);
      await fixture.whenStable();
      expect([24, 48]).toContain(width() / span().width);
    });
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
    state.take(placeOf('swamp'));
    await press('Enter');
    expect(told()).toContain('Swamp');
  });

  const selected = () => host.querySelector('[role=tab][aria-selected=true]')!.textContent;

  it('opens on Map, with a random map of the settings and the seed that show there', async () => {
    expect(selected()).toBe('Map');
    expect([...host.querySelectorAll<HTMLInputElement>('app-map-maker app-choice input:checked')].map(({ value }) => value)).toEqual(['36 × 22', 'continent', 'temperate']);
    expect(host.querySelector<HTMLInputElement>('.make input')!.value).toBe('seed1');
    expect(host.querySelector('pre')!.textContent).toContain("seed: 'seed1',");
    expect(host.querySelector('app-map-maker header h2')!.textContent).toBe('This map in code');
    expect(all<HTMLButtonElement>('.bar button', 'Undo')[0].disabled).toBe(true);
    await open('Island');
    await click('[role=tab]', 'Map');
    expect(host.querySelector('app-map-maker header h2')!.textContent).toBe('These settings in code');
  });

  it('opens on Paint with the map of a link, and has the settings of any visit under Map', async () => {
    state.take(placeOf('void'));
    state.paint([0, 1, 2], true);
    const shared = state.shared();
    await visitLink((await packed(shared))!);
    await eventually(() => expect(state.shared()).toEqual(shared));
    await fixture.whenStable();
    expect([selected(), state.canUndo()]).toEqual(['Paint', false]);
    await click('[role=tab]', 'Map');
    expect(state.random()).toMatchObject({ land: 'continent', climate: 'temperate' });
  });

  it('opens on Map where the link cannot be read, and says so', async () => {
    await visitLink('xyz');
    await eventually(async () => {
      await fixture.whenStable();
      expect(status()).toContain('could not be read');
    });
    expect([selected(), state.isRandom()]).toEqual(['Map', true]);
  });

  it('moves between the tabs with the arrow keys', async () => {
    expect(all('[role=tab]').map(({ textContent }) => textContent)).toEqual(['Paint', 'Map', 'Gallery', 'Style', 'Recipe', 'Inside']);
    await click('[role=tab]', 'Paint');
    all('[role=tab]', 'Paint')[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    await fixture.whenStable();
    expect(selected()).toBe('Inside');
  });

  it('tells what is wrong in the recipe', async () => {
    await click('[role=tab]', 'Paint');
    await click('.blocks input[value="vineyard 1"]');
    await click('[role=tab]', 'Recipe');
    expect(host.querySelector('h2')!.textContent).toBe('Recipe of “Vineyard”');
    const text = host.querySelector('textarea')!;
    text.value = '{"ground": {"base": "#123456"}, "props": [{"part": "rock", "amount": 80}]}';
    text.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(all('.problems li')[0].textContent.replace(/\s+/g, ' ').trim()).toBe('props.0.amount amount is from 1 to 9; 9 is taken.');
  });

  it('has a bridge beside the ways, in three sizes, and shows its recipe on one over a river', async () => {
    await click('[role=tab]', 'Paint');
    expect(names().slice(names().indexOf('Road'), names().indexOf('Road') + 3)).toEqual(['Road', 'Track', 'Bridge']);
    await click('.blocks input[value="bridge 1"]');
    await click('.chosen label', 'Large');
    expect(state.block().look).toEqual({ kind: 'bridge', size: 'large' });
    await click('[role=tab]', 'Recipe');
    const { cols, cells, looks } = (fixture.debugElement.query(By.directive(HexMapView)).componentInstance as HexMapView).map();
    const bridge = looks.length - 1;
    expect(looks[bridge]).toMatchObject({ bridge: {}, size: 'large' });
    const first = Array.from(cells).indexOf(bridge);
    expect([first - cols, first - 1, first + cols].map(cell => looks[cells[cell]])).toEqual(['river', 'road', 'river']);
  });

  it('says so when the recipe is no JSON, and opens one for a block with a built-in picture', async () => {
    await click('[role=tab]', 'Paint');
    await click('.actions button', 'Edit its recipe');
    expect(document.activeElement).toBe(all('[role=tab]', 'Recipe')[0]);
    expect(host.querySelector('textarea')).toBeNull();
    await click('#panel button', 'New block');
    expect(host.querySelector('h2')!.textContent).toBe('Recipe of “Forest 2”');
    const text = host.querySelector('textarea')!;
    expect(document.activeElement).toBe(text);
    text.value = '';
    text.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(all('.problems li')[0].textContent).toContain('This is not JSON yet: ');
    expect(host.querySelector('textarea')).toBe(text);
  });

  it('copies a block, sets the copy apart, names it and removes it', async () => {
    await click('[role=tab]', 'Paint');
    await click('.blocks input[value="forest 1"]');
    expect(all('.actions button', 'Remove')).toEqual([]);
    await click('.actions button', 'Copy');
    expect(names().slice(2, 5)).toEqual(['Forest', 'Forest 2', 'Hills']);
    expect(status()).toContain('“Forest 2” is added.');
    expect(host.querySelector('.chosen h2')!.textContent).toBe('Every “Forest 2” on the map');
    await click('app-choice input[value=dense]');
    expect(state.blocks().filter(({ from }) => from === 'forest').map(({ look }) => look)).toEqual([{ kind: 'forest' }, { kind: 'forest', density: 'dense' }]);

    const field = host.querySelector<HTMLInputElement>('.field input')!;
    const write = async (name: string) => {
      field.value = name;
      field.dispatchEvent(new Event('change'));
      await fixture.whenStable();
    };
    await write('Thicket');
    expect(names()).toContain('Thicket');
    await write('');
    expect([field.value, state.block().name]).toEqual(['Forest 2', undefined]);
    await write('Forest 2 ');
    expect(state.block().name).toBeUndefined();

    await click('.chosen header button', 'Reset');
    expect(state.block().look).toEqual({ kind: 'forest' });
    expect(document.activeElement).toBe(all('.actions button', 'Edit its recipe')[0]);
    await click('.actions button', 'Remove');
    expect(names()).not.toContain('Forest 2');
    expect(status()).toBe('“Forest 2” is removed. Its cells are “Forest” now.');
    expect(document.activeElement).toBe(all('.actions button', 'Edit its recipe')[0]);
  });

  it('shows what floats over a block from the start, changes it, and gives it back with Reset', async () => {
    const above = () => all('app-block-picker app-choice fieldset').find(row => row.querySelector('legend')!.textContent === 'Above')!;
    const chosen = () => above().querySelector<HTMLInputElement>('input:checked')!.value;
    await click('[role=tab]', 'Paint');
    state.take(placeOf('mountain'));
    await fixture.whenStable();
    expect(chosen()).toBe('none');
    state.styleId.set('xianxia');
    await fixture.whenStable();
    expect(chosen()).toBe('clouds');
    above().querySelector<HTMLInputElement>('input[value=none]')!.click();
    await fixture.whenStable();
    expect([chosen(), state.block().look]).toEqual(['none', { kind: 'mountain', above: 'none' }]);
    await click('app-block-picker button', 'Reset');
    expect(chosen()).toBe('clouds');
  });

  it('hides the copies of what the scale has no use for, but not the chosen one', async () => {
    await click('[role=tab]', 'Paint');
    state.scale.set('village');
    state.take(placeOf('garden'));
    state.copy();
    state.scale.set('region');
    await fixture.whenStable();
    expect(names().filter(name => name.startsWith('Garden'))).toEqual(['Garden 2']);
    state.take(placeOf('grass'));
    await fixture.whenStable();
    expect(names().filter(name => name.startsWith('Garden'))).toEqual([]);
  });

  describe('with random maps', () => {
    const slider = (label: string) => all<HTMLLabelElement>('app-slider label', label)[0].control as HTMLInputElement;
    const slide = async (label: string, value: number, end = true) => {
      slider(label).value = `${value}`;
      slider(label).dispatchEvent(new Event('input'));
      if (end) slider(label).dispatchEvent(new Event('change'));
      await fixture.whenStable();
    };
    const checked = () => [...host.querySelectorAll<HTMLInputElement>('app-map-maker app-choice input:checked')].map(({ value }) => value);
    const seed = () => host.querySelector<HTMLInputElement>('.make input')!;
    const code = () => host.querySelector('pre')!.textContent;

    it.each(['Paint', 'Map', 'Gallery', 'Style', 'Recipe'])('makes another with one press, with %s open', async tab => {
      await click('[role=tab]', tab);
      const before = state.cells();
      await click('.bar button', 'Random map');
      const first = state.cells();
      await click('.bar button', 'Random map');
      expect([before, first]).not.toContainEqual(state.cells());
      await click('.bar button', 'Undo');
      expect(state.cells()).toBe(first);
    });

    it('sets the sliders to the climate, which is one\'s own once they are moved', async () => {
      await click('[role=tab]', 'Map');
      expect(checked()).toEqual(['36 × 22', 'continent', 'temperate']);
      await click('app-choice input[value=alpine]');
      expect(['Warmth', 'Wetness', 'Mountains'].map(label => slider(label).valueAsNumber)).toEqual([0.35, 0.5, 0.85]);
      expect(code()).toContain('...CLIMATES.alpine,');
      await slide('Towns', 7);
      expect([checked(), state.random().towns]).toEqual([['36 × 22', 'continent', 'alpine'], 7]);
      await slide('Wetness', 0.9);
      expect(checked()).toEqual(['36 × 22', 'continent', 'own']);
      expect(state.random()).toMatchObject({ temperature: 0.35, moisture: 0.9, mountains: 0.85 });
      await click('.bar button', 'Undo');
      expect([checked(), slider('Wetness').valueAsNumber]).toEqual([['36 × 22', 'continent', 'alpine'], 0.5]);
    });

    it('takes back what one drag did with the keys while the slider has the focus, and each drag for itself', async () => {
      await click('[role=tab]', 'Map');
      for (const value of [0.2, 0.3]) await slide('Warmth', value, false);
      // Back where it began, which is no change.
      await slide('Warmth', 0.55, false);
      slider('Warmth').dispatchEvent(new Event('pointerdown'));
      for (const value of [0.7, 0.8]) await slide('Warmth', value, false);
      const undo = () => slider('Warmth').dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
      undo();
      expect(state.random()).toMatchObject({ climate: 'own', temperature: 0.55 });
      undo();
      expect([state.random().climate, state.canUndo()]).toEqual(['temperate', false]);
    });

    it('keeps what was painted after a drag that ended where it began', async () => {
      await click('[role=tab]', 'Map');
      slider('Warmth').dispatchEvent(new Event('pointerdown'));
      for (const value of [0.7, 0.55]) await slide('Warmth', value, false);
      state.take(placeOf('void'));
      state.paint([0, 1, 2], true);
      const painted = state.cells();
      await slide('Warmth', 0.6);
      expect(state.cells()).not.toEqual(painted);
      await click('.bar button', 'Undo');
      expect(state.cells()).toBe(painted);
      expect(slider('Warmth').valueAsNumber).toBe(0.55);
    });

    it('keeps the map before a drag that goes on after it was undone', async () => {
      await click('[role=tab]', 'Map');
      const before = state.cells();
      slider('Warmth').dispatchEvent(new Event('pointerdown'));
      await slide('Warmth', 0.7, false);
      state.undo();
      await slide('Warmth', 0.8);
      expect(state.cells()).not.toEqual(before);
      state.undo();
      expect([state.cells(), state.canUndo()]).toEqual([before, false]);
    });

    it('makes the map of a seed that is typed, again with Enter, and another one without any', async () => {
      await click('[role=tab]', 'Map');
      const type = async (text: string, event: Event) => {
        seed().value = text;
        seed().dispatchEvent(event);
        await fixture.whenStable();
      };
      const enter = (init?: KeyboardEventInit) => new KeyboardEvent('keydown', { key: 'Enter', ...init });
      await type(' treasure ', new Event('change'));
      const made = state.cells();
      expect([seed().value, state.random().seed]).toEqual(['treasure', 'treasure']);
      expect(code()).toContain("seed: 'treasure',");
      await open('Island');
      await click('[role=tab]', 'Map');
      await type('treasure', new Event('change'));
      expect(state.cells()).not.toEqual(made);
      for (const composing of [{ isComposing: true }, { keyCode: 229 }]) await type('treasure', enter(composing));
      expect(state.cells()).not.toEqual(made);
      await type('treasure', enter());
      expect(state.cells()).toEqual(made);
      await type(' ', new Event('change'));
      expect([seed().value, state.random().seed]).toEqual(['seed2', 'seed2']);
    });

    it('copies the code, and says so', async () => {
      await click('[role=tab]', 'Map');
      const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
      await click('header button', 'Copy code');
      expect(write).toHaveBeenCalledWith(code());
      expect(status()).toBe('The code is copied.');
      write.mockRejectedValue(new Error('denied'));
      await click('header button', 'Copy code');
      expect(status()).toContain('did not copy');
    });
  });

  it('says that there is no room for more blocks', async () => {
    await click('[role=tab]', 'Paint');
    // The village needs the vineyard.
    await click('.blocks input[value="vineyard 1"]');
    state.remove();
    for (let i = 0; i < MOST_ADDED; i++) state.copy();
    await fixture.whenStable();
    expect(all<HTMLButtonElement>('.actions button', 'Copy')[0].disabled).toBe(true);
    const before = state.cells();
    await open('Village');
    expect(state.cells()).toBe(before);
    expect(status()).toContain('no more than 60');
  });

  it('changes to the other language, but for the names somebody gave', async () => {
    await click('[role=tab]', 'Paint');
    state.copy();
    state.copy();
    state.rename('Thicket');
    await fixture.whenStable();
    const button = all('nav button', '中文')[0];
    button.focus();
    await click('nav button', '中文');
    expect(names().slice(2, 5)).toEqual(['森林', '森林 2', 'Thicket']);
    expect(document.documentElement.lang).toBe('zh-TW');
    expect(document.activeElement!.textContent.trim()).toBe('English');
  });

  it('leads to the source code, on a page of its own so that the map stays', async () => {
    const link = host.querySelector<HTMLAnchorElement>('nav a')!;
    expect(link.href).toBe('https://github.com/hsinyu-chen/pixel-hexmap');
    expect(link.target).toBe('_blank');
    expect(link.getAttribute('aria-label')).toBe('Source code on GitHub');
    await click('nav button', '中文');
    expect(link.getAttribute('aria-label')).toBe('GitHub 上的原始碼');
  });

  describe('where the link is copied', () => {
    const LINK = /^(.*)#map=(.+)$/;
    afterEach(() => history.replaceState(null, '', '/'));

    it.each(['', '#map=xyz'])('gives the page as it was opened, its file named, and leaves the address alone: with "%s" in it', async hash => {
      const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
      history.replaceState(null, '', `/some/index.html?a=1${hash}`);
      const address = location.href;
      await click('.top .main');
      await eventually(() => expect(write).toHaveBeenCalledOnce());
      const [, page, map] = LINK.exec(write.mock.calls[0][0])!;
      expect(page).toBe(address.split('#')[0]);
      expect(await unpacked(map)).toEqual(state.shared());
      expect(location.href).toBe(address);
    });

    it('gives the map as it was changed since the page was opened by a link', async () => {
      await open('Island');
      const opened = await packed(state.shared());
      await visitLink(opened!);
      await eventually(() => expect(state.isRandom()).toBe(false));
      state.take(placeOf('void'));
      state.paint([0, 1, 2], true);
      const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
      await click('.top .main');
      await eventually(() => expect(write).toHaveBeenCalledOnce());
      expect((await unpacked(LINK.exec(write.mock.calls[0][0])![2]))!.cells).toEqual(state.cells());
      expect(location.hash).toBe(`#map=${opened}`);
    });

    it('shows the link to select where it cannot be copied', async () => {
      vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
      const address = location.href;
      await click('.top .main');
      const box = host.querySelector<HTMLDialogElement>('dialog[aria-labelledby=link-title]')!;
      await eventually(() => expect(box.open).toBe(true));
      const field = box.querySelector('input')!;
      expect(await unpacked(LINK.exec(field.value)![2])).toEqual(state.shared());
      expect([field.selectionStart, field.selectionEnd]).toEqual([0, field.value.length]);
      expect(location.href).toBe(address);
      const { violations } = await axe.run(host, { rules: { 'color-contrast': { enabled: false } } });
      expect(violations.map(({ id }) => id)).toEqual([]);
    });

    it('undoes nothing behind the box with the link', async () => {
      vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
      const before = state.cells();
      state.another();
      const cells = state.cells();
      await click('.top .main');
      const box = host.querySelector<HTMLDialogElement>('dialog[aria-labelledby=link-title]')!;
      await eventually(() => expect(box.open).toBe(true));
      const undo = () => box.querySelector('button')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
      undo();
      expect(state.cells()).toBe(cells);
      box.close();
      undo();
      expect(state.cells()).toBe(before);
    });
  });

  describe('with Taiwan', () => {
    const STILL_PAINTING = new Promise<boolean>(() => { /* Never. */ });

    /** How many pixels a cell is wide. */
    const side = () => parseFloat(surface().style.width) / mapSpan(state.size()).width;

    it('opens it from far away, and is as near as before with the next map', async () => {
      const before = side();
      await open('Taiwan');
      expect([state.size(), state.styleId(), side()]).toEqual([{ cols: 571, rows: 775 }, 'modern', 2]);
      await click('.bar button', 'Random map');
      expect(side()).toBe(before);
      state.undo();
      await fixture.whenStable();
      expect(side()).toBe(2);
      state.undo();
      await fixture.whenStable();
      expect(side()).toBe(before);
    });

    it('opens it as far away while the map glides, and the next one where that was going', async () => {
      vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList);
      vi.useFakeTimers({ toFake: ['performance', 'requestAnimationFrame', 'cancelAnimationFrame'] });
      await click('.bar button[aria-label="Zoom out"]');
      vi.advanceTimersByTime(20);
      await fixture.whenStable();
      expect(side()).toBeLessThan(48);
      expect(side()).toBeGreaterThan(24);
      await open('Taiwan');
      vi.advanceTimersByTime(1000);
      await fixture.whenStable();
      expect(side()).toBe(2);
      await click('.bar button', 'Random map');
      expect(side()).toBe(24);
    });

    it('has it painted in no other size than the one it opens in', async () => {
      const widths: number[] = [];
      vi.spyOn(HexView.prototype, 'show').mockImplementation(() => {
        widths.push(parseFloat(surface().style.width));
        return STILL_PAINTING;
      });
      await open('Taiwan');
      expect(widths).toEqual([mapSpan(state.size()).width * 2]);
    });

    it('says that it opens until the first piece of it shows, and nothing once somebody paints on it', async () => {
      const making = () => host.querySelector('.making')?.textContent;
      const show = vi.spyOn(HexView.prototype, 'show').mockReturnValue(STILL_PAINTING);
      await open('Taiwan');
      expect([state.isMaking(), making()]).toEqual([false, expect.stringContaining('Opening the map')]);
      show.mock.lastCall![1]!.onFirst!();
      await fixture.whenStable();
      expect(making()).toBeUndefined();
      state.take(placeOf('void'));
      state.paint([0], true);
      await fixture.whenStable();
      expect(making()).toBeUndefined();
    });

    it('goes on saying so where the map before that shows late', async () => {
      const show = vi.spyOn(HexView.prototype, 'show').mockReturnValue(STILL_PAINTING);
      await open('Island');
      const { onFirst } = show.mock.lastCall![1]!;
      await open('Taiwan');
      onFirst!();
      await fixture.whenStable();
      expect(host.querySelector('.making')?.textContent).toContain('Opening the map');
    });

    it('does not shut the keyboard out of the map while one that comes back opens', async () => {
      await open('Taiwan');
      await click('.bar button', 'Random map');
      vi.spyOn(HexView.prototype, 'show').mockReturnValue(STILL_PAINTING);
      state.undo();
      await fixture.whenStable();
      expect([host.querySelector('.making')?.textContent, host.querySelector<HTMLElement>('.scroll')!.inert]).toEqual([expect.stringContaining('Opening the map'), false]);
    });

    it('says no more that it opens where it cannot be painted', async () => {
      vi.spyOn(console, 'error').mockReturnValue();
      vi.spyOn(HexView.prototype, 'show').mockRejectedValue(new Error('no memory'));
      await open('Taiwan');
      await eventually(async () => {
        await fixture.whenStable();
        expect([host.querySelector('.making'), host.querySelector('app-scrolled-map p')?.textContent]).toEqual([null, expect.any(String)]);
      });
    });

    it('says whose data it is made of for as long as it is there, painted on or not', async () => {
      const data = () => host.querySelector('main .data')?.textContent;
      expect(data()).toBeUndefined();
      await open('Taiwan');
      expect(data()).toContain('ESA WorldCover');
      state.take(placeOf('void'));
      state.paint([0], true);
      await click('[role=tab]', 'Style');
      expect(data()).toContain('ESA WorldCover');
      await click('main .data button');
      expect(selected()).toBe('Gallery');
      expect(all('article li')).toHaveLength(4);
      await click('.bar button', 'Random map');
      expect(data()).toBeUndefined();
    });

    it('is a link of its name, until something about it is changed', async () => {
      const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
      const copied = async () => {
        write.mockClear();
        await click('.top .main');
        await eventually(() => expect(write).toHaveBeenCalledOnce());
        return write.mock.calls[0][0].split('#')[1];
      };
      await open('Taiwan');
      expect(await copied()).toBe('taiwan');
      state.take(placeOf('void'));
      state.paint([3], true);
      expect(await copied()).toMatch(/^map=.{1,1500}$/);
    });

    it('opens as it comes at a link that is pasted later, whatever was set before', async () => {
      state.fog.set(true);
      state.gridLines.set(true);
      state.set('density', 'dense');
      location.hash = 'taiwan';
      await eventually(() => expect(state.ready()?.id).toBe('taiwan'));
      expect([state.fog(), state.gridLines(), state.blocks()[placeOf('forest')].look]).toEqual([false, false, { kind: 'forest' }]);
    });

    it('says so where it cannot be fetched, and leaves the map there is with what can be undone', async () => {
      vi.spyOn(console, 'error').mockReturnValue();
      vi.spyOn(READY_MAPS, 'taiwan').mockRejectedValue(new Error('offline'));
      state.paint([0, 1], true);
      const cells = state.cells();
      await open('Taiwan');
      await eventually(() => expect(status()).toContain('could not be loaded'));
      expect([state.cells(), state.ready(), state.canUndo()]).toEqual([cells, null, true]);
    });

    it('opens at the link of its name, among the ready-made maps and with nothing to undo', async () => {
      await visitAt('taiwan');
      await eventually(() => expect(state.ready()?.id).toBe('taiwan'));
      await fixture.whenStable();
      expect([selected(), state.canUndo()]).toEqual(['Gallery', false]);
    });
  });

  describe('with the kingdom', () => {
    beforeEach(() => {
      vi.spyOn(READY_MAPS, 'kingdom').mockResolvedValue(SMALL_COUNTRY);
      showAtOnce();
    });

    const labels = () => all('.surface .name').map(({ textContent }) => textContent);
    const scroll = () => host.querySelector<HTMLElement>('.scroll')!;
    const isThere = () => eventually(async () => {
      await fixture.whenStable();
      expect([state.near() !== null, scroll().inert]).toEqual([true, false]);
    });
    const openIt = async () => {
      await open('Kingdom');
      await isThere();
    };
    const zoom = async (way: 'in' | 'out', times: number) => {
      for (let i = 0; i < times; i++) await click(`.bar button[aria-label="Zoom ${way}"]`);
    };
    const isWhole = () => eventually(async () => {
      await fixture.whenStable();
      expect(host.querySelector('.doing')).toBeNull();
      expect(crew.started.every(({ isEnded }) => isEnded)).toBe(true);
    });

    it('names its places from far away, and what is in them once the streets show', async () => {
      await openIt();
      await isWhole();
      vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
      await zoom('out', 20);
      expect(labels()).toEqual(['Town', 'Wood']);
      await zoom('in', 20);
      expect(labels()).toEqual(['Town', 'Wood', 'Old quarter', 'Tower']);
      await click('nav button', '中文');
      expect(labels()).toEqual(['城', '林', '舊區', '塔']);
    });

    it('says that it is to look at, with nothing to paint, no fog and no grid lines, until another map comes', async () => {
      const [intro, said] = [() => host.querySelector('.top p')!.textContent, () => all('main .data', 'This map is to look at')];
      expect([intro(), said()]).toEqual([expect.stringContaining('Paint on this one'), []]);
      await openIt();
      expect([intro(), said().length]).toEqual([expect.not.stringContaining('Paint'), 1]);
      const cells = state.cells();
      firePointer(surface(), 'pointerdown', { x: 0, y: 0, type: 'mouse' });
      firePointer(surface(), 'pointerup', { x: 0, y: 0, type: 'mouse' });
      surface().click();
      expect(state.cells()).toBe(cells);
      const boxes = () => ['Fog', 'Grid lines'].map(label => all<HTMLLabelElement>('.toggle', label)[0].querySelector('input')!.disabled);
      expect(boxes()).toEqual([true, true]);
      const { violations } = await axe.run(host, { rules: { 'color-contrast': { enabled: false } } });
      expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0].html}`)).toEqual([]);
      await click('.bar button', 'Random map');
      expect([boxes(), labels(), said()]).toEqual([[false, false], [], []]);
      expect(crew.started.every(({ isEnded }) => isEnded)).toBe(true);
    });

    it.each([['left', 0, 1, []], ['middle', 1, 4, [[30, 20]]], ['right', 2, 2, [[30, 20]]]])('with the %s button held moves as every other map does', async (_name, button, buttons, moves) => {
      await openIt();
      const moved = vi.spyOn(scroll(), 'scrollBy').mockReturnValue();
      firePointer(surface(), 'pointerdown', { x: 100, y: 100, type: 'mouse', button, buttons });
      await fixture.whenStable();
      expect(surface().classList.contains('held')).toBe(moves.length > 0);
      firePointer(surface(), 'pointermove', { x: 70, y: 80, type: 'mouse', button: -1, buttons });
      firePointer(surface(), 'pointerup', { x: 70, y: 80, type: 'mouse', button, buttons: 0 });
      expect(moved.mock.calls).toEqual(moves);
    });

    it('moves by the arrow keys', async () => {
      await openIt();
      vi.spyOn(scroll(), 'clientWidth', 'get').mockReturnValue(800);
      vi.spyOn(scroll(), 'clientHeight', 'get').mockReturnValue(400);
      const moved = vi.spyOn(scroll(), 'scrollBy').mockReturnValue();
      for (const key of ['ArrowRight', 'ArrowUp', 'Enter']) surface().dispatchEvent(new KeyboardEvent('keydown', { key }));
      expect(moved.mock.calls).toEqual([[{ left: 200, top: 0 }], [{ left: 0, top: -100 }]]);
    });

    it('is a link of its name, whatever was open before it and after it, and the page stays where it is', async () => {
      const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
      const copied = async () => {
        write.mockClear();
        const address = location.href;
        await click('.top .main');
        await eventually(() => expect(write).toHaveBeenCalledOnce());
        expect(location.href).toBe(address);
        return write.mock.calls[0][0].split('#')[1];
      };
      await open('Island');
      await openIt();
      expect(await copied()).toBe('kingdom');
      await visitAt('kingdom');
      await isThere();
      expect([selected(), state.canUndo(), await copied()]).toEqual(['Gallery', false, 'kingdom']);
      await visitAt('taiwan');
      await eventually(() => expect(state.ready()?.id).toBe('taiwan'));
      await openIt();
      expect(await copied()).toBe('kingdom');
      await open('Village');
      expect(await copied()).toBe('village');
      await click('.bar button', 'Undo');
      await isThere();
      expect(await copied()).toBe('kingdom');
    });

    it('shows from far away alone where no worker can make it, and says so', async () => {
      vi.spyOn(console, 'error').mockReturnValue();
      const { startMaker } = crew;
      crew = Object.assign(crewHere(), { startMaker: () => Object.assign(startMaker(), { fateOf: () => 'loss' }) });
      fixture.destroy();
      TestBed.resetTestingModule();
      await visit();
      await open('Kingdom');
      await isThere();
      expect([all('main .data', 'This browser cannot').length, labels()]).toEqual([1, []]);
    });
  });

  it('opens the map of a link that is pasted later, on Paint, and stays where it is when it cannot', async () => {
    expect(selected()).toBe('Map');
    location.hash = `map=${await packed({ ...state.shared(), style: 'oasis' })}`;
    await eventually(() => expect(state.styleId()).toBe('oasis'));
    await fixture.whenStable();
    expect(selected()).toBe('Paint');
    await click('[role=tab]', 'Style');
    location.hash = 'map=xyz';
    await eventually(async () => {
      await fixture.whenStable();
      expect(status()).toContain('could not be read');
    });
    expect([selected(), state.styleId()]).toEqual(['Style', 'oasis']);
  });
});
