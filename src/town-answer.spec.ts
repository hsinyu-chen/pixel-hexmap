import { describe, expect, it } from 'vitest';
import { townFromAnswer } from './town-answer.js';
import { MOST_IN_TOWN, townPrompt } from './town-prompts.js';

const near = (from: string, more: object = {}) => ({ from, heading: '', direction: 'unsaid', said: '', unit: 'm', distance: 0, ...more });
const THING = { about: '', place: '', side: 'unsaid', out: 'unsaid', by: 'none', near: [] };
const ANSWER = {
  rest: 'poor',
  bridges_said: 'two bridges',
  bridges: 2,
  quarters: [
    { ...THING, name: 'The Docks', about: ' Warehouses. ', place: 'along the western edge', side: 'west', out: 'edge', by: 'river', kind: 'harbour', kind_from: 'setting' },
    { ...THING, name: 'Old Quarter', kind: 'old', kind_from: 'guess' },
  ],
  sites: [
    { ...THING, name: 'The Blue Heron', in: 'The Docks', large: false, crossing: 'none', near: [near('Harrowgate', { heading: 'south of the market', direction: 'south', said: 'ten minutes', unit: 'minutes_on_foot', distance: 10 }), near('Old Quarter', { said: '400 m', distance: 400 })] },
    { ...THING, name: 'The Keep', in: 'The Hill', large: true, side: 'here', crossing: 'great_bridge' },
  ],
  grounds: [{ ...THING, name: 'Potter Field', cover: 'grass', size: 'small', out: 'outside' }],
};
const read = (change: object = {}) => townFromAnswer({ ...ANSWER, ...change }, 'Harrowgate')!;
const siteWith = (change: object) => read({ sites: [{ ...ANSWER.sites[1], ...change }] }).sites[0];

describe('townPrompt', () => {
  const { system, schema } = townPrompt('Harrowgate');

  it('asks for what the reader reads, and names the town and what is known to be there', () => {
    expect(Object.keys((schema as { properties: object }).properties)).toEqual(Object.keys(ANSWER));
    expect(system).toContain('what is in Harrowgate and where in it');
    const { items } = (schema as { properties: { sites: { items: { required: string[]; properties: { near: { items: { required: string[] } } } } } } }).properties.sites;
    expect([...items.required].sort()).toEqual(Object.keys(ANSWER.sites[0]!).sort());
    expect([...items.properties.near.items.required].sort()).toEqual(Object.keys(near('The Docks')).sort());
    expect(system).toMatch(/^- large: /m);
    expect(system).toMatch(/^- crossing: /m);
    expect(JSON.stringify(schema)).toContain('"here","unsaid"');
    expect(system).toContain('only where its unit is none of these');
    expect(system).not.toMatch(/undefined|\[object|Some of what/);
    expect(townPrompt('Harrowgate', ['The Docks', 'The Keep']).system).toContain('\nSome of what the setting has there: The Docks, The Keep.\n');
  });

  it('names every value that there is to choose from, and every field: a model may not see the schema', () => {
    const [values, keys]: [unknown[], string[]] = [[], []];
    const look = (part: unknown): void => {
      if (typeof part !== 'object' || part === null) return;
      for (const [key, value] of Object.entries(part)) {
        if (key === 'enum') values.push(...value as unknown[]);
        if (key === 'properties') keys.push(...Object.keys(value as object));
        look(value);
      }
    };
    look(schema);
    expect(values.filter(value => !system.includes(value as string))).toEqual([]);
    expect(keys.filter(key => key !== 'name' && !system.includes(`${key}: `) && !system.includes(`${key}, `))).toEqual([]);
  });
});

describe('townFromAnswer', () => {
  it('reads what is in the town and where, with the words of the setting and all ways in metres', () => {
    const town = read();
    expect(town).toMatchObject({ rest: 'poor', bridges: { count: 2, words: 'two bridges' } });
    expect(town.quarters).toEqual([
      { name: 'The Docks', about: 'Warehouses.', side: 'west', out: 'edge', words: 'along the western edge', by: 'river', near: [], kind: 'harbour', kindFrom: 'setting' },
      { name: 'Old Quarter', about: '', side: null, out: null, words: '', by: 'none', near: [], kind: 'old', kindFrom: 'guess' },
    ]);
    const [heron, keep] = town.sites;
    expect(heron).toMatchObject({ in: 'The Docks', large: false, crossing: null });
    expect(heron!.near.map(({ from, direction, words }) => [from, direction, words])).toEqual([['Harrowgate', 'south', { direction: 'south of the market', distance: 'ten minutes' }], ['Old Quarter', null, { direction: '', distance: '400 m' }]]);
    expect(heron!.near[0]!.metres).toBeGreaterThan(500);
    expect(heron!.near[0]!.metres).toBeLessThan(1000);
    expect(heron!.near[1]!.metres).toBeCloseTo(400);
    expect(heron!.near.map(({ minutes }) => minutes)).toEqual([10, null]);
    expect(keep).toMatchObject({ side: 'here', in: null, large: true, crossing: 'great_bridge' });
    expect(town.grounds[0]).toMatchObject({ cover: 'grass', size: 'small', out: 'outside' });
  });

  it('has a number of bridges only with the words for it, none being one', () => {
    expect(read({ bridges: 0, bridges_said: 'no bridge at all' }).bridges).toEqual({ count: 0, words: 'no bridge at all' });
    expect(read({ bridges: 0, bridges_said: 'none' }).bridges).toEqual({ count: 0, words: 'none' });
    for (const words of ['', 'unsaid']) expect(read({ bridges: 0, bridges_said: words }).bridges).toBeNull();
    expect(read({ bridges: 'two' }).bridges).toBeNull();
    for (const bridges of [-1, 2.5]) expect(read({ bridges }).bridges).toBeNull();
  });

  it('has no more bridges than there is place for, however many are written, which its schema leaves room for', () => {
    for (const bridges of [MOST_IN_TOWN.bridges, 51, 300]) expect(read({ bridges }).bridges).toMatchObject({ count: 50 });
    expect((townPrompt('Harrowgate').schema as { properties: object }).properties).toMatchObject({ bridges: { type: 'integer', minimum: 0, maximum: 999_999_999 } });
  });

  it('has everything once, and nothing without a name or by that of the town', () => {
    const again = { ...ANSWER.sites[1]!, name: 'Old Quarter' };
    expect(read({ sites: [again, { ...again, name: '' }, { ...again, name: 'Harrowgate' }, 'The Mill', ...ANSWER.sites, ANSWER.sites[0]] }).sites.map(({ name }) => name)).toEqual(['The Blue Heron', 'The Keep']);
    const many = Array.from({ length: 40 }, (_, i) => ({ ...again, name: `House ${i}` }));
    expect(read({ sites: many }).sites).toHaveLength(MOST_IN_TOWN.sites);
    const { quarters, grounds } = read({ quarters: many, grounds: many.map(one => ({ ...one, name: `The ${one.name}` })) });
    expect([quarters.length, grounds.length]).toEqual([MOST_IN_TOWN.quarters, MOST_IN_TOWN.grounds]);
    expect(siteWith({ near: ['The Docks', 'Old Quarter', 'Potter Field'].map(from => near(from, { distance: 50 })) }).near).toHaveLength(MOST_IN_TOWN.near);
  });

  it('leaves out a way from what is not there, from the thing itself, and one that says nothing', () => {
    const direction = { direction: 'north', heading: 'north of it' };
    expect(siteWith({ near: [near('Saltmouth', direction)] }).near).toEqual([]);
    expect(siteWith({ near: [near('The Keep', direction)] }).near).toEqual([]);
    expect(siteWith({ near: [near('The Docks')] }).near).toEqual([]);
    expect(siteWith({ near: [near('The Docks', { ...direction, distance: 'far' })] }).near).toMatchObject([{ direction: 'north', metres: null }]);
    expect(siteWith({ near: 'The Docks' }).near).toEqual([]);
  });

  it('takes the number of the model where the setting has more than one, and no word of the question for one of the setting', () => {
    const walk = { said: '5 to 8 minutes', unit: 'minutes_on_foot', distance: 5 };
    expect(siteWith({ place: 'unsaid', near: [near('The Docks', { ...walk, heading: 'unsaid' })] })).toMatchObject({ words: '', near: [{ minutes: 5, words: { direction: '', distance: '5 to 8 minutes' } }] });
    expect(siteWith({ near: [near('The Docks', { ...walk, unit: 'hours_on_foot' })] }).near[0]!.minutes).toBeNull();
    const minutesOf = (said: string, distance: number) => siteWith({ near: [near('The Docks', { ...walk, said, distance })] }).near[0]!.minutes;
    expect([minutesOf('兩、三條街,約三分鐘', 3), minutesOf('一個半到兩個小時', 105)]).toEqual([3, 105]);
    expect(siteWith({ near: [near('The Docks', { said: '二、三百公尺', distance: 250 })] }).near[0]).toMatchObject({ metres: 250, minutes: null });
    expect(siteWith({ near: [near('The Docks', { heading: 'to the east', direction: 'east', said: 'none' })] }).near[0]!.words).toEqual({ direction: 'to the east', distance: '' });
  });

  it('goes by the number in the words where the model worked it out, and has no distance in a unit that is none', () => {
    const metresOf = (more: object) => siteWith({ near: [near('The Docks', { direction: 'north', ...more })] }).near[0]!.metres;
    expect(siteWith({ near: [near('The Docks', { said: '10 minutes', unit: 'minutes_on_foot', distance: 0.8 })] }).near[0]!.minutes).toBe(10);
    expect([metresOf({ said: 'two streets away', distance: 200 }), metresOf({ said: '300 feet', distance: 91 })]).toEqual([200, 91]);
    expect([metresOf({ unit: 'streets', distance: 2 }), metresOf({ unit: 'days_by_ship', distance: 1e306 }), metresOf({ distance: -5 })]).toEqual([null, null, null]);
    expect(siteWith({ near: [near('The Docks', { direction: 'north', unit: 'minutes_on_foot', distance: 1e308 })] }).near[0]).toMatchObject({ metres: null, minutes: null });
  });

  it('takes what is usual for a value that there is none of', () => {
    const wrong = { side: 'up', out: 'far', by: 'swamp', kind: 'haunted', cover: 'lava', size: 'huge', large: 'yes', crossing: 'tunnel' };
    const all = Object.fromEntries(Object.entries({ quarters: ANSWER.quarters, sites: ANSWER.sites, grounds: ANSWER.grounds }).map(([key, list]) => [key, list.map(one => ({ ...one, ...wrong }))]));
    const { rest, quarters, sites, grounds } = read({ ...all, rest: 'haunted' });
    expect(rest).toBeNull();
    expect(quarters[0]).toMatchObject({ side: null, out: null, by: 'none', kind: 'ordinary', kindFrom: 'guess' });
    expect(read({ quarters: [{ ...ANSWER.quarters[0], kind_from: 'rumour' }] }).quarters[0]).toMatchObject({ kind: 'harbour', kindFrom: 'guess' });
    expect(sites[0]).toMatchObject({ large: false, crossing: null });
    expect(grounds[0]).toMatchObject({ cover: 'grass', size: 'medium' });
  });

  it('is null for what is no town, and a town can have nothing in it', () => {
    for (const answer of [null, 'a town', [], {}, { quarters: 'none' }]) expect(townFromAnswer(answer, 'Harrowgate')).toBeNull();
    for (const list of ['quarters', 'sites', 'grounds']) expect(townFromAnswer({ [list]: [] }, 'Harrowgate')).toEqual({ rest: null, bridges: null, quarters: [], sites: [], grounds: [] });
  });
});
