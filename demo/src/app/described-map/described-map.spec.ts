import { TestBed } from '@angular/core/testing';
import { LLMHttpError } from '@hcs/llm-core';
import { TERRAIN_KINDS, UNSEEN } from 'pixel-hexmap';
import { mapPrompt } from 'pixel-hexmap/prompt';
import { describe, expect, it } from 'vitest';
import { CASTLE_ANSWER, RIVER_ANSWER, WALL_ANSWER } from '../../../../src/testing/map-answers';
import { askerPage } from '../asker/asker-page';
import { BUILT_IN, SavedModels } from '../models/saved-models';
import { packed, unpacked } from '../share';
import { eventually } from '../testing/eventually';
import { mapQuestion } from './map-question';

const PAINT = 0;
const MAP = 1;
const ANSWER = { ...RIVER_ANSWER, style: 'oasis' };

describe('DescribedMap', () => {
  const page = askerPage(MAP, 'app-described-map', ANSWER);
  const { openTab, visit, maker, button, told, press, saved, connected, choose, type, draw, answer, violations } = page;

  const kinds = () => page.state.cells().map(place => page.state.blocks()[place].from);
  /** The kinds of terrain in the cells of the map that `written` comes to. */
  const planned = (written: object) => {
    const { cells, looks } = mapQuestion('').read(written)!.map;
    return Array.from(cells, look => looks[look]);
  };
  const isShown = (written: object = ANSWER) => JSON.stringify(kinds()) === JSON.stringify(planned(written));

  it('offers to connect a model while there is none, above the random maps', async () => {
    expect(maker().textContent).toContain('draws a whole map');
    expect([button('Connect a model') !== undefined, maker().querySelector('form')]).toEqual([true, null]);
    expect(maker().compareDocumentPosition(page.host.querySelector('app-map-maker')!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    const cells = page.state.cells();
    page.host.querySelector<HTMLButtonElement>('app-map-maker .main')!.click();
    expect(page.state.cells()).not.toBe(cells);
  });

  it('draws the map of a sentence in the style the model picked, says what lies where, and takes both back in one step', async () => {
    await connected();
    page.state.styleId.set('parchment');
    const [cells, random] = [page.state.cells(), page.state.random()];
    await type('  A river ');
    await draw();
    expect([page.asked[0].system, page.asked[0].contents]).toEqual([mapPrompt({ cols: 36, rows: 22 }).system, [{ role: 'user', parts: [{ text: 'A river' }] }]]);
    expect(told()).toBe('The model is drawing your map.');
    expect(maker().querySelector('.told.visually-hidden')).not.toBeNull();
    await answer();
    expect([isShown(), page.state.styleId(), page.state.isRandom()]).toEqual([true, 'oasis', false]);
    expect(told()).toContain('Your map is drawn.');
    expect(told()).toContain(ANSWER.plan);
    expect(button('Use this map instead')).toBeUndefined();
    page.state.undo();
    expect([page.state.cells(), page.state.styleId(), page.state.random(), page.state.canUndo()]).toEqual([cells, 'parchment', random, false]);
  });

  it.each([['river', RIVER_ANSWER], ['castle', CASTLE_ANSWER], ['wall', WALL_ANSWER]])('puts a true answer in place, of blocks that are always there, and in a link: %s', async (_, written) => {
    await connected();
    const blocks = page.state.blocks();
    await type('A map');
    await draw();
    await answer({ text: JSON.stringify(written) });
    expect([isShown(written), page.state.blocks()]).toEqual([true, blocks]);
    const link = (await packed(page.state.shared()))!;
    expect((await unpacked(link))!.cells).toEqual(page.state.cells());
  });

  it('draws the kinds as the visitor set them', async () => {
    await connected();
    page.state.take(TERRAIN_KINDS.indexOf('forest'));
    page.state.set('density', 'dense');
    await type('A river');
    await draw();
    await answer();
    expect(page.state.blocks()[page.state.cells()[kinds().indexOf('forest')]].look).toEqual({ kind: 'forest', density: 'dense' });
  });

  it('keeps the style where the model names none there is', async () => {
    await connected();
    page.state.styleId.set('gothic');
    await type('A river');
    await draw();
    await answer({ text: JSON.stringify({ ...ANSWER, style: 'baroque' }) });
    expect([isShown(), page.state.styleId()]).toEqual([true, 'gothic']);
  });

  it('puts somebody in the fog into the first town', async () => {
    await connected();
    page.state.fog.set(true);
    page.state.walk(5);
    const walked = page.state.walked();
    await type('A river');
    await draw();
    await answer();
    const here = page.state.here();
    expect([page.state.walked().length, kinds()[here], kinds().indexOf('town')]).toEqual([1, 'town', here]);
    expect([page.state.map().cells[here] === UNSEEN, Array.from(page.state.map().cells).includes(UNSEEN)]).toEqual([false, true]);
    page.state.undo();
    expect(page.state.walked()).toEqual(walked);
  });

  it.each<[string, () => void]>([
    ['painted', () => { page.state.take(TERRAIN_KINDS.indexOf('void')); page.state.paint([0], true); }],
    ['took another map', () => page.state.another()],
  ])('leaves the map to somebody who %s meanwhile, until they ask for the new one', async (_, act) => {
    await connected();
    await type('A river');
    await draw();
    act();
    const [cells, style] = [page.state.cells(), page.state.styleId()];
    await answer();
    expect([page.state.cells(), page.state.styleId()]).toEqual([cells, style]);
    expect(told()).toContain('the one on the page is different');
    expect(told()).toContain(ANSWER.plan);
    expect(await violations()).toEqual([]);
    button('Use this map instead')!.focus();
    await press('Use this map instead');
    expect([isShown(), page.state.styleId(), button('Use this map instead')]).toEqual([true, 'oasis', undefined]);
    expect(told()).toContain('Your map is drawn. Undo');
    expect(document.activeElement).toBe(button('Draw the map'));
    page.state.undo();
    await page.fixture.whenStable();
    expect([page.state.cells(), page.state.styleId()]).toEqual([cells, style]);
    expect(button('Use this map instead')).toBeDefined();
  });

  it.each<[string, () => void]>([
    ['undone', () => page.state.undo()],
    ['painted over', () => { page.state.take(TERRAIN_KINDS.indexOf('void')); page.state.paint([0], true); }],
    ['another one', () => page.state.another()],
  ])('offers the map again where the one on the page is %s, and only there', async (_, act) => {
    await connected();
    await type('A river');
    await draw();
    await answer();
    act();
    await page.fixture.whenStable();
    expect([told().includes('the one on the page is different'), told().includes(ANSWER.plan)]).toEqual([true, true]);
    await press('Use this map instead');
    expect([isShown(), page.state.styleId(), told().includes('Your map is drawn. Undo'), button('Use this map instead')]).toEqual([true, 'oasis', true, undefined]);
  });

  it.each<[string, () => Promise<void>, string]>([
    ['is stopped', () => press('Stop'), ''],
    ['fails', () => answer(new Error('no')), 'The service could not do it.'],
  ])('keeps a map that waits while the next is drawn, and when that %s', async (_, end, why) => {
    await connected();
    await type('A river');
    await draw();
    page.state.another();
    await answer();
    await type('A desert');
    await draw();
    expect(button('Use this map instead')).toBeDefined();
    await end();
    expect([...maker().querySelectorAll('.told')].map(({ textContent, classList }) => [textContent.includes(ANSWER.plan), classList.contains('failed')])).toEqual([...(why ? [[false, true]] : []), [true, false]]);
    expect(told()).toContain(why);
    await press('Use this map instead');
    expect(isShown()).toBe(true);
    await draw();
    await answer({ text: JSON.stringify(CASTLE_ANSWER) });
    expect([isShown(CASTLE_ANSWER), told().includes(ANSWER.plan), told().includes(CASTLE_ANSWER.plan)]).toEqual([true, false, true]);
  });

  it('asks nothing for a key that is held down', async () => {
    await connected();
    await type('A river');
    const isSent = (target: Element, repeat: boolean) => target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat, bubbles: true, cancelable: true }));
    for (const target of [button('Draw the map')!, maker().querySelector('input[name=sentence]')!]) expect([isSent(target, false), isSent(target, true)]).toEqual([true, false]);
  });

  it('is not given up for a block that is nowhere on the map and removed meanwhile', async () => {
    await connected();
    page.state.copy();
    await type('A river');
    await draw();
    page.state.remove();
    await answer();
    expect(isShown()).toBe(true);
  });

  it.each([['the chosen model', ['Mine']], ['every model', ['Mine', 'Other']]])('keeps a map that waits when %s is deleted, and tells of that beside it', async (_, gone) => {
    await connected();
    await type('A river');
    await draw();
    page.state.another();
    await answer();
    for (const id of gone) await page.storage.delete(id);
    await page.refreshed();
    expect([...maker().querySelectorAll('.told')].map(({ textContent, classList }) => [textContent.includes(ANSWER.plan), textContent.includes('can no longer be used'), classList.contains('failed')])).toEqual([[false, true, true], [true, false, false]]);
    expect(maker().querySelector('.tellings')!.nextElementSibling).toBe(button('Use this map instead'));
    expect(await violations()).toEqual([]);
    await press('Use this map instead');
    expect(isShown()).toBe(true);
    expect(maker().contains(document.activeElement)).toBe(true);
  });

  it.each<[string, () => void]>([
    ['took another block', () => page.state.take(TERRAIN_KINDS.indexOf('swamp'))],
    ['walked', () => { page.state.fog.set(true); page.state.walk(9); }],
    ['painted and undid that', () => { page.state.take(TERRAIN_KINDS.indexOf('void')); page.state.paint([0], true); page.state.undo(); }],
  ])('puts it in place for somebody who only %s meanwhile', async (_, act) => {
    await connected();
    await type('A river');
    await draw();
    act();
    await answer();
    expect(isShown()).toBe(true);
  });

  it('gives the map up when a link is opened meanwhile, and one that waits', async () => {
    await connected();
    await type('A river');
    const opened = async (style: 'oasis' | 'gothic') => {
      location.hash = `map=${await packed({ ...page.state.shared(), style })}`;
      await eventually(() => expect(page.state.styleId()).toBe(style));
      await openTab(MAP);
    };
    await draw();
    await opened('gothic');
    expect(told()).toBe('You opened another map, so the one being drawn was given up.');
    page.asked[0].answer({ text: JSON.stringify(ANSWER) });
    await new Promise(resolve => setTimeout(resolve));
    expect([isShown(), button('Stop')]).toEqual([false, undefined]);
    await draw();
    page.state.another();
    await answer();
    expect(button('Use this map instead')).toBeDefined();
    await opened('oasis');
    expect([told(), button('Use this map instead'), isShown()]).toEqual(['', undefined, false]);
  });

  it('goes on while another tab shows', async () => {
    await connected();
    await type('A river');
    await draw();
    await openTab(2);
    page.asked[0].answer({ text: JSON.stringify(ANSWER) });
    await eventually(() => expect(isShown()).toBe(true));
    await openTab(MAP);
    expect(told()).toContain(ANSWER.plan);
  });

  it('stops at once, and leaves the map', async () => {
    await connected();
    await type('A river');
    const cells = page.state.cells();
    await draw();
    button('Stop')!.focus();
    await press('Stop');
    expect([told(), button('Stop'), document.activeElement === button('Draw the map')]).toEqual(['', undefined, true]);
    page.asked[0].answer({ text: JSON.stringify(ANSWER) });
    await new Promise(resolve => setTimeout(resolve));
    expect(page.state.cells()).toBe(cells);
  });

  it('says what went wrong, and so of an answer that makes no map', async () => {
    await connected();
    await type('A river');
    const cells = page.state.cells();
    await draw();
    await answer(new LLMHttpError('OpenAI API error (500): {"error": {"message": "out of memory"}}', 500));
    expect(told()).toContain('It said: out of memory');
    await draw();
    await answer({ text: JSON.stringify({ ...ANSWER, things: [] }) });
    expect(told()).toContain('could not be read');
    expect(maker().querySelector('.told.failed')).not.toBeNull();
    expect(page.state.cells()).toBe(cells);
  });

  describe('beside the blocks', () => {
    const blocks = () => page.host.querySelector<HTMLElement>('app-block-maker')!;
    const submit = (where: HTMLElement) => where.querySelector<HTMLButtonElement>('button[type=submit]')!;
    const fill = async (where: HTMLElement, sentence: string) => {
      const field = where.querySelector<HTMLInputElement>('input[name=sentence]')!;
      field.value = sentence;
      field.dispatchEvent(new Event('input'));
      await page.fixture.whenStable();
    };

    it('asks for no block while a map is drawn, and tells each tab only what became of its own', async () => {
      await connected();
      await type('A river');
      await draw();
      await openTab(PAINT);
      await fill(blocks(), 'Glass');
      submit(blocks()).click();
      await new Promise(resolve => setTimeout(resolve, 20));
      await page.fixture.whenStable();
      expect([page.asked.length, submit(blocks()).getAttribute('aria-disabled')]).toEqual([1, 'true']);
      expect(blocks().querySelector('.told:not(.visually-hidden)')!.textContent.trim()).toBe('The model is drawing your map.');
      page.asked[0].answer(new Error('no'));
      await eventually(() => expect(submit(blocks()).getAttribute('aria-disabled')).toBe('false'));
      expect(blocks().querySelector('.told')).toBeNull();
      await openTab(MAP);
      expect(told()).toContain('The service could not do it.');
    });

    it('asks for no map while a block is made, which Stop here ends', async () => {
      await connected();
      await type('A river');
      await openTab(PAINT);
      await fill(blocks(), 'Glass');
      submit(blocks()).click();
      await eventually(() => expect(page.asked.length).toBe(1));
      await openTab(MAP);
      submit(maker()).click();
      await new Promise(resolve => setTimeout(resolve, 20));
      expect([page.asked.length, told()]).toEqual([1, 'The model is making your block.']);
      await press('Stop');
      await draw();
      await answer();
      expect([page.asked.length, isShown()]).toEqual([2, true]);
    });

    it('tells that a block is made beside its own failure, not as one', async () => {
      await connected();
      await type('A river');
      await draw();
      await answer(new Error('no'));
      await openTab(PAINT);
      await fill(blocks(), 'Glass');
      submit(blocks()).click();
      await eventually(() => expect(page.asked.length).toBe(2));
      await openTab(MAP);
      const boxes = () => [...maker().querySelectorAll('.told:not(.visually-hidden)')].map(({ textContent, classList }) => [textContent.includes('is making your block'), classList.contains('failed')]);
      expect(boxes()).toEqual([[false, true], [true, false]]);
      await press('Stop');
      expect(boxes()).toEqual([[false, true]]);
    });

    it('leaves a map that waits where it is while a block is made', async () => {
      await connected();
      await type('A river');
      await draw();
      page.state.another();
      await answer();
      await openTab(PAINT);
      await fill(blocks(), 'Glass');
      submit(blocks()).click();
      await eventually(() => expect(page.asked.length).toBe(2));
      await openTab(MAP);
      expect(told()).toMatch(/^The model is making your block\..*Your map is drawn/);
      expect(maker().querySelector('.tellings')!.nextElementSibling).toBe(button('Use this map instead'));
    });

    it('has one choice of a model with them', async () => {
      await connected();
      await openTab(PAINT);
      const select = blocks().querySelector('select')!;
      expect(select.value).toBe('Mine');
      select.value = 'Other';
      select.dispatchEvent(new Event('change'));
      await openTab(MAP);
      expect(maker().querySelector('select')!.value).toBe('Other');
    });
  });

  describe('with a model in the browser', () => {
    it('says that it makes blocks only, and offers to connect one', async () => {
      const browser = await visit('available');
      const isOffered = () => {
        expect(maker().textContent).toContain('built into this browser makes blocks only');
        expect([maker().querySelector('form'), [...maker().querySelectorAll('button')].map(({ textContent }) => textContent.trim())]).toEqual([null, ['Connect a model']]);
      };
      isOffered();
      TestBed.inject(SavedModels).choose(BUILT_IN);
      await page.fixture.whenStable();
      isOffered();
      expect([browser.createdFrom, TestBed.inject(SavedModels).chosen(), told()]).toEqual([[], BUILT_IN, '']);
      expect(await violations()).toEqual([]);
    });

    it('tells of a block it makes, and stops that, where there is no other model', async () => {
      const browser = await visit('available');
      TestBed.inject(SavedModels).choose(BUILT_IN);
      await openTab(PAINT);
      const block = page.host.querySelector<HTMLElement>('app-block-maker')!;
      const field = block.querySelector<HTMLInputElement>('input[name=sentence]')!;
      field.value = 'Glass';
      field.dispatchEvent(new Event('input'));
      await page.fixture.whenStable();
      block.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
      await eventually(() => expect(browser.asked.length).toBe(1));
      await openTab(MAP);
      expect([told(), maker().querySelector('.clock')!.textContent]).toEqual(['The model is making your block.', 'Drawing, 0 s']);
      expect(await violations()).toEqual([]);
      button('Stop')!.focus();
      await press('Stop');
      expect([told(), button('Stop'), document.activeElement === button('Connect a model')]).toEqual(['', undefined, true]);
    });

    it('lets somebody who chose it choose another, and asks nothing before', async () => {
      const browser = await visit('downloadable');
      TestBed.inject(SavedModels).choose(BUILT_IN);
      await saved('Mine');
      const select = maker().querySelector('select')!;
      expect([select.value, select.selectedOptions[0].disabled, button('Draw the map')!.disabled]).toEqual([BUILT_IN, true, true]);
      expect(maker().textContent).toContain('built into this browser makes blocks only');
      expect([button('Download it'), maker().querySelector('summary')!.textContent]).toEqual([undefined, 'Your key, your words and the cost']);
      expect(await violations()).toEqual([]);
      await type('A river');
      maker().querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      await new Promise(resolve => setTimeout(resolve, 20));
      expect([page.asked, browser.asked, browser.createdFrom]).toEqual([[], [], []]);
      await choose('Mine');
      expect(maker().textContent).not.toContain('makes blocks only');
      await draw();
      await answer();
      expect(isShown()).toBe(true);
    });
  });

  it.each(['en', 'zh'])('has nothing axe finds, in %s', async language => {
    if (language === 'zh') {
      [...page.host.querySelectorAll<HTMLButtonElement>('nav button')].at(-1)!.click();
      await page.fixture.whenStable();
    }
    expect(await violations()).toEqual([]);
    await connected();
    await type('A river');
    await draw();
    expect(await violations()).toEqual([]);
    page.asked[0].answer({ text: JSON.stringify(ANSWER) });
    await eventually(() => expect(isShown()).toBe(true));
    await page.fixture.whenStable();
    expect(await violations()).toEqual([]);
  });
});
