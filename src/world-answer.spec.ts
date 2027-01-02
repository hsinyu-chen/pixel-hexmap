import { describe, expect, it } from 'vitest';
import { farFrom, neighborsOf } from './hex-layout.js';
import { Chance } from './random/chance.js';
import { sentenceOf, worldMap, type World } from './random/index.js';
import { fittedScope, isTownOfMore, landRadius, scopeFromAnswer, toldFromAnswer, worldFromAnswer, worldFromTold, type PlannedScope, type ToldLand, type ToldWorld } from './world-answer.js';
import { BETWEEN, MOST, SCALES, coversOf, scopePrompt, worldPrompt } from './world-prompts.js';

const SCOPE = { scale: 'world', map_of: 'The Marches', in_it: ['The Downs', 'Harrowgate'], plan: 'x', climate: 'temperate', age: 'Horses and carts.', style: 'gothic', ways: 'tracks', between: 'farmland', outside: ['The Empire', 'Nowhere'], lands: ['The Downs', 'The Teeth'], places: [{ name: 'Harrowgate', inside: ['The Old School', 'The Docks'] }, { name: 'Saltmouth', inside: [] }, { name: 'High Pass', inside: [] }], guessed: ['The Old School'], lakes: ['Mirror'], rivers: ['Harrow', 'Beck'], sea: ['west'], contradictions: ['The keep is both old and new.'] };
const scope: PlannedScope = { ...scopeFromAnswer(SCOPE)!, across: 300 };
const where = (from: string, direction: string, distance: number, unit = 'km') => [{ from, direction, unit, distance }];
const ANSWER = {
  lands: [
    { name: 'The Downs', where: where('Harrowgate', 'south', 80), radius: 50, height: 'rolling', cover: 'mostly_fields' },
    { name: 'The Teeth', where: where('Harrowgate', 'east', 2, 'days_on_horseback'), radius: 40, height: 'mountains', cover: 'bare_rock' },
  ],
  places: [
    { name: 'Harrowgate', kind: 'walled_city', about: ' The seat of the duke. ', where: where('Harrowgate', 'here', 0), by: 'river' },
    { name: 'Saltmouth', kind: 'town', about: 'Fishers.', where: where('Harrowgate', 'west', 100), by: 'sea' },
    { name: 'High Pass', kind: 'pass', about: '', where: where('The Teeth', 'here', 0), by: 'none' },
  ],
  lakes: [{ name: 'Mirror', where: where('Harrowgate', 'north', 60), radius: 12 }],
  rivers: [{ name: 'Harrow', through: ['The Teeth', 'Harrowgate', 'Oldtown'], into: 'sea' }, { name: 'Beck', through: ['The Downs'], into: 'Mirror' }],
  outside: [{ name: 'The Empire', direction: 'northeast' }, { name: 'Nowhere', direction: 'up' }],
};

describe('the prompts for a world', () => {
  it('ask for what the readers read, and name what the map is of', () => {
    const keysOf = (schema: object) => Object.keys((schema as { properties: object }).properties);
    expect(keysOf(scopePrompt().schema)).toEqual(Object.keys(SCOPE));
    expect(keysOf(worldPrompt(scope).schema)).toEqual(Object.keys(ANSWER));
    expect(scopePrompt('The Old School').system).toContain('map_of: The Old School\n');
    expect(worldPrompt(scope).system).toContain('a map of The Marches');
    for (const { system } of [scopePrompt(), worldPrompt(scope)]) expect(system).not.toMatch(/undefined|\[object/);
    expect(JSON.stringify(worldPrompt({ ...scope, lands: [], lakes: [], rivers: [] }).schema)).not.toContain('"enum":[]');
    expect(JSON.stringify(worldPrompt({ ...scope, lakes: ['Harrow'] }).schema)).toContain('"enum":["Harrow","Beck","sea","edge"]');
    expect(() => worldPrompt({ ...scope, places: [] })).toThrow('`places` is []; it takes at least one.');
  });

  it('leave the scale to the model, or have it as it is told', () => {
    const scaleOf = (...asked: Parameters<typeof scopePrompt>) => (scopePrompt(...asked).schema as { properties: { scale: { enum: string[] } } }).properties.scale.enum;
    expect([scaleOf(), scaleOf('The Old School'), scaleOf(undefined, 'world'), scaleOf('The Old School', 'town')]).toEqual([['world', 'town'], ['world', 'town'], ['world'], ['town']]);
    expect(scopePrompt(undefined, 'world').system).toMatch(/^scale: world, which is .+\nmap_of: the name of the smallest one in the setting that has more than one town/m);
    expect(scopePrompt('The Old School', 'town').system).toMatch(/^scale: town, which is .+\nmap_of: The Old School$/m);
  });

  it('name every value that there is to choose from: a model may not see the schema', () => {
    const valuesOf = (schema: unknown): unknown[] => (typeof schema !== 'object' || schema === null ? [] : Object.entries(schema).flatMap(([key, value]: [string, unknown]) => (key === 'enum' ? value as unknown[] : valuesOf(value))));
    for (const { system, schema } of [scopePrompt(), scopePrompt('The Old School'), scopePrompt(undefined, 'town'), worldPrompt(scope)]) expect(valuesOf(schema).filter(value => !system.includes(value as string))).toEqual([]);
  });
});

describe('the land that a place is in', () => {
  const told = (name: string, more: object) => toldFromAnswer({ ...ANSWER, places: ANSWER.places.map(place => (place.name === name ? { ...place, ...more } : place)) }, scope)!.places.find(place => place.name === name)!;

  it('is asked for where there are lands, as one of them or none', () => {
    const fieldsOf = (lands: readonly string[]) => (worldPrompt({ ...scope, lands }).schema as { properties: { places: { items: { properties: Record<string, { enum?: string[] }>; required: string[] } } } }).properties.places.items;
    expect([fieldsOf(scope.lands).properties['in'].enum, fieldsOf(scope.lands).required.includes('in')]).toEqual([['The Downs', 'The Teeth', 'none'], true]);
    expect([fieldsOf([]).properties['in'], worldPrompt({ ...scope, lands: [] }).system.includes('- in:')]).toEqual([undefined, false]);
  });

  it('is told beside where the place is from others, which says the same as without it', () => {
    for (const more of [{}, { where: [{ from: 'Harrowgate', heading: '', direction: 'unsaid', said: '', unit: 'km', distance: 0 }] }]) {
      const { in: into, ...place } = told('Saltmouth', { ...more, in: 'The Downs' });
      expect([into, place]).toEqual(['The Downs', told('Saltmouth', more)]);
    }
  });

  it('is null where that is none of them, and left out for a name that there is no land of', () => {
    expect(told('Saltmouth', { in: 'none' }).in).toBeNull();
    for (const into of ['The Moon', 'Harrowgate', 7, undefined]) expect('in' in told('Saltmouth', { in: into })).toBe(false);
  });

  it('takes the place as its own, and no more ground along for one that lies past it', () => {
    const lands = [{ name: 'The Downs', where: where('Harrowgate', 'here', 0), radius: 90, height: 'flat', cover: 'grass' }];
    const coverOf = (into: string | undefined, distance: number, more: object = { where: where('Harrowgate', 'west', distance) }) => {
      const places = [ANSWER.places[0], { ...ANSWER.places[1], by: 'none', in: into, ...more }];
      return (worldFromAnswer({ places, lands }, { ...scope, lands: ['The Downs'] })!.world.grounds![0] as unknown as { cover: { radius: number; past: unknown[] } }).cover;
    };
    expect([coverOf('none', 85).past.length, coverOf('The Downs', 85).past.length, coverOf('The Downs', 120).past.length]).toEqual([1, 0, 0]);
    expect([coverOf('none', 85).radius, coverOf('The Downs', 85).radius > 90, coverOf('The Downs', 120).radius]).toEqual([90, true, 90]);
    // A way and a distance from a land that the setting has no words for put a place in it, unless it is in none.
    const guessed = { where: [{ from: 'The Downs', heading: '', direction: 'west', said: '', unit: 'km', distance: 60 }] };
    expect([coverOf(undefined, 60, guessed).past.length, coverOf('none', 60, guessed).past.length]).toEqual([0, 1]);
  });
});

describe('coversOf', () => {
  it('has lands that are built over only where people made all of the land, and the second prompt offers no more', () => {
    for (const between of Object.keys(BETWEEN) as (keyof typeof BETWEEN)[]) {
      const isMade = ['streets', 'yards', 'halls'].includes(between);
      expect(coversOf(between).includes('built'), between).toBe(isMade);
      expect(JSON.stringify(worldPrompt({ ...scope, between })).includes('built'), between).toBe(isMade);
    }
  });

  it('makes a land that is built over the same as all around it', () => {
    const built = worldFromAnswer({ ...ANSWER, lands: [{ name: 'The Downs', height: 'flat', cover: 'built', where: [{ from: 'Harrowgate', direction: 'south', distance: 100 }] }] }, { ...scope, between: 'streets' })!.world as World & { readonly grounds: readonly object[] };
    expect(built.between).toBe('streets');
    expect(Object.keys(built.grounds[0]).sort()).toEqual(['at', 'cover', 'height', 'radius']);
  });
});

describe('worldFromTold', () => {
  it('takes a cover for grass that is not for such a map, or is none, and tells of it', () => {
    const table = toldFromAnswer(ANSWER, scope)!;
    const landsOf = (cover: string, between: PlannedScope['between']) => {
      const { world, problems } = worldFromTold({ ...table, lands: table.lands.map(land => ({ ...land, ...(land.name === 'The Downs' && { cover: cover as ToldLand['cover'] }) })) }, { ...scope, between });
      return { grounds: world.grounds, covers: problems.filter(({ code }) => code === 'unfit-cover') };
    };
    const told = [{ code: 'unfit-cover', of: 'land', name: 'The Downs', taken: 'grass' }];
    for (const between of ['farmland', 'wilderness'] as const) expect(landsOf('built', between)).toEqual({ ...landsOf('grass', between), covers: told });
    expect(landsOf('lava', 'yards')).toEqual({ ...landsOf('grass', 'yards'), covers: told });
    expect([landsOf('built', 'yards').covers, landsOf('forest', 'farmland').covers]).toEqual([[], []]);
  });
});

describe('scopeFromAnswer', () => {
  it('reads what the map shows', () => {
    expect(scopeFromAnswer(SCOPE)).toEqual({ mapOf: 'The Marches', across: 800, unit: 'km', sea: ['west'], climate: 'temperate', ways: 'tracks', between: 'farmland', age: 'Horses and carts.', style: 'gothic', lands: SCOPE.lands, places: SCOPE.places, lakes: SCOPE.lakes, rivers: SCOPE.rivers, outside: SCOPE.outside, contradictions: ['The keep is both old and new.'], guessed: ['The Old School'], named: ['The Downs', 'The Teeth', 'Harrowgate', 'Saltmouth', 'High Pass', 'Mirror', 'Harrow', 'Beck'] } satisfies PlannedScope);
  });

  it('has as guessed only what is inside of a place', () => {
    expect(scopeFromAnswer({ ...SCOPE, guessed: ['The Docks', 'Saltmouth', 'The Lost Inn', 3, 'The Docks'] })!.guessed).toEqual(['The Docks']);
  });

  it('has the size of the scale, and between the places what goes with that', () => {
    const read = (scale: string, between: string) => {
      const { across, unit, between: taken } = scopeFromAnswer({ ...SCOPE, scale, between })!;
      return `${across} ${unit}, ${taken}`;
    };
    expect(Object.keys(SCALES).map(scale => read(scale, 'wilderness'))).toEqual(['800 km, wilderness', '5000 m, streets']);
    expect([read('town', 'halls'), read('world', 'halls'), read('town', 'rails'), read('moon', 'rails')]).toEqual(['5000 m, halls', '800 km, farmland', '5000 m, streets', '800 km, farmland']);
  });

  it('takes what is usual for what it cannot read, and is null without a place', () => {
    expect(scopeFromAnswer({ map_of: 'A', scale: 'moon', sea: ['up', 'east', 'east', 3], ways: 'rails', between: 'rails', climate: 'wet', places: [{ name: 'B' }, { name: 'B', inside: ['C'] }, 'D', { name: ' ' }] })).toEqual({ mapOf: 'A', across: 800, unit: 'km', sea: ['east'], climate: 'temperate', ways: 'tracks', between: 'farmland', age: '', style: null, lands: [], places: [{ name: 'B', inside: [] }], lakes: [], rivers: [], outside: [], contradictions: [], guessed: [], named: ['B'] });
    expect(scopeFromAnswer({ ...SCOPE, sea: [] })).toHaveProperty('sea', null);
    for (const style of ['unsaid', 'toString', 'Gothic', 3]) expect(scopeFromAnswer({ ...SCOPE, style })).toHaveProperty('style', null);
    for (const bad of [null, 'x', [], {}, { map_of: 'A', scale: 'town' }, { map_of: 'A', places: [{ name: ' ' }] }]) expect(scopeFromAnswer(bad)).toBeNull();
  });

  it('tells all that was named as in it, once each, also what is more than a map has', () => {
    const many = Array.from({ length: MOST.places + 2 }, (_, i) => ({ name: `Village ${i}`, inside: [] }));
    const { places, named } = scopeFromAnswer({ ...SCOPE, in_it: ['The Marches', 'The Downs', 'Raven Post', 'The Empire', 'Raven Post'], places: many })!;
    const names = many.map(({ name }) => name), shown = names.slice(0, MOST.places);
    expect(places.map(({ name }) => name)).toEqual(shown);
    expect(named).toEqual(['The Downs', 'The Teeth', ...shown, 'Mirror', 'Harrow', 'Beck', 'Raven Post', ...names.slice(MOST.places)]);
    const waters = Array.from({ length: MOST.waters + 2 }, (_, i) => `Beck ${i}`);
    expect(scopeFromAnswer({ ...SCOPE, rivers: waters })!.named.slice(-2)).toEqual(waters.slice(-2));
  });

  it('tells nothing as in it that is beside the map, and all that is on it, whatever list that came from', () => {
    const namedOf = (answer: object) => scopeFromAnswer({ ...SCOPE, map_of: 'Harrowgate', ...answer })!.named;
    expect(namedOf({ scale: 'town', lakes: [], rivers: [] })).toEqual(['The Old School', 'The Docks']);
    expect(namedOf({})).toEqual(['The Downs', 'The Teeth', 'Harrowgate', 'Saltmouth', 'High Pass', 'Mirror', 'Harrow', 'Beck']);
    expect(namedOf({ map_of: 'The Marches', places: [{ name: 'The Teeth', inside: ['The Old Mine'] }, ...SCOPE.places] })).toContain('The Old Mine');
  });

  it('has the name of the first place where the map has none, and all that is on it', () => {
    const unnamed = { map_of: '', scale: 'world', in_it: ['Harrowgate', 'Saltmouth', 'The Old Mast'], climate: 'cold', age: '', ways: 'tracks', between: 'wilderness', outside: [], lands: [], places: [{ name: 'Harrowgate', inside: [] }, { name: 'Saltmouth', inside: ['The Docks'] }, { name: 'The Old Mast', inside: [] }], lakes: [], rivers: [], sea: [], contradictions: [] };
    const read = scopeFromAnswer(unnamed)!;
    expect(read).toMatchObject({ mapOf: 'Harrowgate', across: 800, unit: 'km', places: unnamed.places });
    expect(worldPrompt(read).system).toContain('a map of Harrowgate');
    expect(scopeFromAnswer({ ...unnamed, map_of: ' ' })).toEqual(read);
    expect(scopeFromAnswer({ ...unnamed, places: [{ name: ' ', inside: ['The Docks'] }, ...unnamed.places] })).toEqual(read);
    for (const places of [[], [{ name: '' }]]) expect(scopeFromAnswer({ ...unnamed, lands: ['The Downs'], places })).toBeNull();
  });
});

describe('isTownOfMore', () => {
  it('is a map of one town in a setting that names anything outside of it', () => {
    const read = (scale: string, outside: readonly string[]) => isTownOfMore(scopeFromAnswer({ ...SCOPE, scale, outside })!);
    expect([read('town', ['The Empire']), read('town', []), read('world', ['The Empire'])]).toEqual([true, false, false]);
  });
});

describe('fittedScope', () => {
  const town = scopeFromAnswer({ ...SCOPE, map_of: 'x', scale: 'town', in_it: ['A'], lands: [], lakes: [], rivers: [], places: [{ name: 'A', inside: [] }] })!;
  /** How far across a map goes that shows places so many metres from A. */
  const fitted = (scope: PlannedScope, ...distances: readonly number[]) => {
    const others = distances.map((distance, i) => ({ name: `P${i}`, kind: 'village', where: where('A', (['east', 'south', 'west', 'north'] as const)[i % 4], distance, 'm') }));
    return fittedScope({ places: [{ name: 'A', kind: 'town' }, ...others] }, { ...scope, places: ['A', ...others.map(({ name }) => name)].map(name => ({ name, inside: [] })) }).across;
  };

  it('has a finer map of a town whose places are as near to each other as rooms, as long as that leaves enough on it', () => {
    expect([fitted(town, 40, 60, 90), fitted(town, 300, 500), fitted(town, 40), fitted(town, 40, 2000, 3000, 4000), fitted(town, 5, 8)]).toEqual([1000, 5000, 1000, 5000, 5000]);
  });

  it('has a map of the world where the setting has something farther off than a map of a town goes', () => {
    const said = (from: string, distance: number, words: string) => [{ from, heading: 'north', direction: 'north', said: words, unit: 'm', distance }];
    const answer = (words: string) => ({
      places: [{ name: 'A', kind: 'town' }, { name: 'B', kind: 'pass', where: said('A', 7200, '7.2 km') }, { name: 'C', kind: 'landmark', where: said('B', 4800, words) }],
      lands: [{ name: 'Docks', where: where('A', 'south', 400, 'm'), radius: 250, height: 'flat', cover: 'built' }],
      lakes: [{ name: 'Pond', where: where('A', 'east', 900, 'm'), radius: 100 }],
    });
    const scope: PlannedScope = { ...town, lands: ['Docks'], lakes: ['Pond'], places: ['A', 'B', 'C'].map(name => ({ name, inside: [] })) };
    const wide = fittedScope(answer('an hour'), scope);
    expect(wide).toMatchObject({ across: 800, unit: 'km', between: 'farmland', askedAcross: 5000, askedUnit: 'm' });
    const told = toldFromAnswer(answer('an hour'), wide)!;
    expect(told.places.slice(1).map(({ where }) => where[0].distance)).toEqual([7.2, 4.8]);
    expect([told.lands[0], told.lakes[0]]).toMatchObject([{ where: [{ distance: 0.4 }], radius: 0.25, cover: 'some_fields' }, { where: [{ distance: 0.9 }], radius: 0.1 }]);
    expect(worldFromTold(told, wide).places.map(({ name }) => name)).toEqual(['A', 'B', 'C']);
    expect(fittedScope(answer('an hour'), { ...scope, between: 'halls' })).toMatchObject({ across: 5000 });
  });

  it('does not take what a model has guessed for a reason to have a map of the world', () => {
    const at = (from: string, distance: number, words: string) => [{ from, heading: 'north', direction: 'north', said: words, unit: 'm', distance }];
    const fit = (toB: string, toC: string) => fittedScope({ places: [{ name: 'A', kind: 'town' }, { name: 'B', kind: 'pass', where: at('A', 7200, toB) }, { name: 'C', kind: 'landmark', where: at('B', 700, toC) }] }, { ...town, places: ['A', 'B', 'C'].map(name => ({ name, inside: [] })) }).unit;
    expect([fit('7.2 km', '700 m'), fit('7.2 km', ''), fit('', '700 m')]).toEqual(['km', 'm', 'm']);
  });

  it('has what nobody says the place of as near to a town as on a map of that, also on one of the world', () => {
    const at = (from: string, distance: number) => [{ from, heading: 'north', direction: 'north', said: 'far', unit: 'm', distance }];
    const answer = { places: [{ name: 'A', kind: 'town' }, { name: 'B', kind: 'pass', where: at('A', 9000) }, { name: 'C', kind: 'landmark', where: [] }, { name: 'D', kind: 'landmark', where: at('Nowhere', 50) }, { name: 'E', kind: 'landmark', where: at('D', 50) }] };
    const wide = fittedScope(answer, { ...town, places: ['A', 'B', 'C', 'D', 'E'].map(name => ({ name, inside: [] })) });
    const told = toldFromAnswer(answer, wide)!;
    expect(told.places.map(({ where }) => where.map(({ from, distance }) => `${from} ${distance}`))).toEqual([[], ['A 9'], ['A 1.25'], ['A 1.25'], ['D 0.05']]);
    expect(worldFromTold(told, wide).places.slice(2).map(({ guesses }) => guesses)).toEqual([['direction', 'distance'], ['direction', 'distance'], []]);
  });

  it('leaves a map of a world and one of any other size as they are', () => {
    const [world, wide] = [{ ...town, across: 800, unit: 'km' as const }, { ...town, across: 3000 }];
    expect([fitted(world, 40, 60), fitted(wide, 40, 60)]).toEqual([800, 3000]);
    expect(fittedScope('x', town)).toBe(town);
  });

  it('reads the units as the model was asked for them, however large the map is then', () => {
    const answer = { places: [{ name: 'A', kind: 'town' }, { name: 'P0', kind: 'village', where: where('A', 'east', 40, 'm') }, { name: 'P1', kind: 'village', where: where('A', 'south', 60, 'm') }, { name: 'P2', kind: 'village', where: where('A', 'west', 90, 'm') }, { name: 'P3', kind: 'village', where: where('A', 'north', 300, 'steps') }] };
    const scope = fittedScope(answer, { ...town, places: ['A', 'P0', 'P1', 'P2', 'P3'].map(name => ({ name, inside: [] })) });
    expect([scope.across, scope.askedAcross]).toEqual([1000, 5000]);
  });
});

describe('the names in a scope', () => {
  const read = (more: object) => scopeFromAnswer({ ...SCOPE, ...more })!;

  it('are on the map only where they are not off it', () => {
    const { lands, places, lakes, outside } = read({ outside: ['The Teeth', 'Saltmouth', 'Mirror', 'The Marches'], lands: [...SCOPE.lands, 'The Marches'] });
    expect([lands, places.map(({ name }) => name), lakes, outside]).toEqual([['The Downs'], ['Harrowgate', 'High Pass'], [], ['The Teeth', 'Saltmouth', 'Mirror']]);
  });

  it('are those inside the place that the map is of, where that is listed with the others: these are beside it', () => {
    const { lands, places } = read({ map_of: 'Harrowgate', lands: ['The Downs', 'The Old School'], places: [{ name: 'The Docks', inside: ['The Crane'] }, ...SCOPE.places, { name: 'Harrowgate', inside: [] }] });
    expect([lands, places]).toEqual([['The Old School'], [{ name: 'The Docks', inside: ['The Crane'] }]]);
  });

  it('have the place that the map is named after where no other place is inside it', () => {
    expect(read({ map_of: 'Saltmouth' }).places.map(({ name }) => name)).toEqual(['Saltmouth', 'Harrowgate', 'High Pass']);
    expect(read({ map_of: 'Saltmouth', in_it: [], lands: [], lakes: [], rivers: [], places: [{ name: 'Saltmouth', inside: ['Saltmouth'] }, { name: 'Harrowgate', inside: [] }] }).places.map(({ name }) => name)).toEqual(['Saltmouth', 'Harrowgate']);
    expect(read({ map_of: 'Harrowgate', scale: 'town', in_it: [], lands: [], lakes: [], rivers: [], places: [{ name: 'Harrowgate', inside: [] }] })).toBeNull();
    const { mapOf, lands, places } = read({ map_of: 'Harrowgate', in_it: [], places: [{ name: 'Harrowgate', inside: ['The Downs'] }] });
    expect([mapOf, lands, places]).toEqual(['Harrowgate', ['The Downs'], [{ name: 'Harrowgate', inside: [] }]]);
  });

  it('have on a map with whole towns the one that it is named after with those around it, and what is inside that not on the map', () => {
    const [town, ...around] = SCOPE.places;
    expect(read({ map_of: 'Harrowgate' }).places).toEqual(SCOPE.places);
    expect(read({ map_of: 'Harrowgate', lands: [], lakes: [], rivers: [], places: [town] }).places).toEqual([town]);
    expect(read({ map_of: 'Harrowgate', scale: 'town' }).places).toEqual(town.inside.map(name => ({ name, inside: [] })));
    expect(read({ map_of: 'Harrowgate', places: [{ ...town, inside: ['Saltmouth', 'High Pass'] }, ...around] }).places).toEqual(around);
  });

  it('are all in what the map is of, however they are listed, where that was not said to be in itself', () => {
    const { lands, places } = read({ map_of: 'Harrowgate', scale: 'town', in_it: ['The Upper Town', 'The Docks', 'The Mint'], lands: ['The Upper Town'], places: [{ name: 'Harrowgate', inside: ['The Docks'] }, { name: 'The Mint', inside: ['The Vault'] }] });
    expect([lands, places]).toEqual([['The Upper Town'], [{ name: 'The Mint', inside: ['The Vault'] }, { name: 'The Docks', inside: [] }]]);
    expect(read({ map_of: 'Harrowgate', scale: 'town', in_it: ['The Docks'], places: [{ name: 'Harrowgate', inside: ['The Docks'] }, { name: 'Saltmouth', inside: [] }] }).places.map(({ name }) => name)).toEqual(['The Docks']);
  });

  it('that a land was said to have inside it are places, but for those that are on the map already', () => {
    const teeth = { name: 'The Teeth', inside: ['The Old Mine', 'High Pass', 'The Hut', 'The Downs', 'Mirror', 'Beck', 'The Empire'] };
    const { lands, places } = read({ places: [teeth, SCOPE.places[0], { name: 'High Pass', inside: ['The Hut'] }] });
    expect(lands).toEqual(SCOPE.lands);
    expect(places).toEqual([SCOPE.places[0], { name: 'High Pass', inside: ['The Hut'] }, { name: 'The Old Mine', inside: [] }]);
  });

  it('say whether anybody lives between the places', () => {
    expect(['farmland', 'wilderness', 'grounds'].map(between => read({ between }).between)).toEqual(['farmland', 'wilderness', 'farmland']);
  });
});

describe('toldFromAnswer', () => {
  const told = toldFromAnswer(ANSWER, scope)!;

  it('has of each thing by what it is placed, in the unit of the scope and in the words of the prompt', () => {
    expect(told.lands[1]).toEqual({ name: 'The Teeth', where: [{ from: 'Harrowgate', direction: 'east', distance: 100, words: {} }], radius: 40, height: 'mountains', cover: 'bare_rock', island: false, about: '' });
    expect(toldFromAnswer({ ...ANSWER, lands: [{ ...ANSWER.lands[0], land: 'Low green hills with sheep.' }] }, scope)!.lands[0].about).toBe('Low green hills with sheep.');
    expect(told.places[0]).toEqual({ name: 'Harrowgate', where: [{ from: 'Harrowgate', direction: 'here', distance: 0, words: {} }], kind: 'walled_city', by: 'river', about: 'The seat of the duke.' });
    expect(told.lakes).toEqual([{ name: 'Mirror', where: [{ from: 'Harrowgate', direction: 'north', distance: 60, words: {} }], radius: 12 }]);
    expect(told.rivers).toEqual(ANSWER.rivers);
    expect(told.outside).toEqual([{ name: 'The Empire', direction: 'northeast' }]);
  });

  it('has what the world is made of, also after it was stored', () => {
    const { problems, ...rest } = JSON.parse(JSON.stringify(told)) as ToldWorld;
    const planned = worldFromTold(rest, scope);
    expect({ ...planned, problems: [...problems, ...planned.problems] }).toEqual(worldFromAnswer(ANSWER, scope));
  });

  it('has what was read otherwise than it was written, which is not told again of a table that was corrected', () => {
    const [keep, saltmouth, ...more] = ANSWER.places;
    const misread = { ...ANSWER, places: [keep, { ...saltmouth, where: [{ from: 'Harrowgate', direction: 'west', distance: 100, unit: 'leagues' }] }, ...more] };
    const read = toldFromAnswer(misread, scope)!;
    expect(read.problems.map(({ code }) => code)).toEqual(['misread']);
    expect(worldFromTold(read, scope).problems.map(({ code }) => code)).not.toContain('misread');
  });

  it('is null where no place can be read', () => {
    expect([toldFromAnswer('none', scope), toldFromAnswer({ ...ANSWER, places: [] }, scope)]).toEqual([null, null]);
  });
});

describe('a direction that the setting has no words for', () => {
  const by = (from: string, direction: string, heading = '') => ({ from, heading, direction, said: '80 km', unit: 'km', distance: 80 });
  const place = (name: string, where: object, more = {}) => ({ name, kind: 'town', where: [where], ...more });
  const read = (sea: PlannedScope['sea'], ...places: object[]) => worldFromAnswer({ places: [place('A', by('A', 'here')), ...places] }, { ...scope, sea, lands: [], lakes: [], rivers: [], places: [] })!;

  it('has several things on that side of the other, each on a spot of its own', () => {
    const { world, places, problems } = read(null, place('B', by('A', 'north')), place('C', by('A', 'north')), place('D', by('A', 'north')));
    const [, ...others] = world.places.map(({ at }) => at);
    expect(others[0]).toEqual({ x: 0, y: -80 });
    for (const [i, { x, y }] of others.entries()) {
      expect(-y).toBeGreaterThan(Math.abs(x) - 1e-9);
      expect(farFrom({ x: 0, y: 0 }, { x, y })).toBeCloseTo(80);
      for (const other of others.slice(i + 1)) expect(farFrom({ x, y }, other)).toBeGreaterThan(20);
    }
    expect([places.map(({ guess }) => guess), problems]).toEqual([[false, true, true, true], []]);
  });

  it('has no thing on the spot of one that the setting has there, whichever comes first', () => {
    const { world } = read(null, place('B', by('A', 'north')), place('C', by('A', 'north', 'north of A')));
    expect(world.places[2].at).toEqual({ x: 0, y: -80 });
    expect(farFrom(world.places[1].at, world.places[2].at)).toBeGreaterThan(20);
  });

  it('tells which of two spots it is that the distances from two things leave', () => {
    const { world } = read(null, { ...place('B', by('A', 'north', 'north of A')) }, { ...place('C', by('A', 'west')), where: [by('A', 'west'), by('B', 'west')] }, { ...place('D', by('A', 'east')), where: [by('A', 'east'), by('B', 'east')] });
    expect(world.places[2].at.x).toBeLessThan(-40);
    expect(world.places[3].at.x).toBeGreaterThan(40);
    const coast = read(['east'], { ...place('B', by('A', 'north', 'north of A')) }, { ...place('C', by('A', 'west')), where: [by('A', 'west'), by('B', 'west')], by: 'sea' });
    expect(coast.world.places[2].at.x).toBeGreaterThan(40);
  });

  it('is still one where a player changed the distance alone', () => {
    const table = toldFromAnswer({ places: [place('A', by('A', 'here')), place('B', by('A', 'north'))] }, scope)!;
    const changed = (words: object) => worldFromTold({ ...table, lands: [], lakes: [], rivers: [], places: [table.places[0], { ...table.places[1], where: [{ from: 'A', direction: 'north', distance: 30, words }] }] }, scope).places[1].guesses;
    expect([changed({ direction: '' }), changed({})]).toEqual([['direction'], []]);
  });

  it('gives way to what the setting does say: another direction, and the side the sea is on', () => {
    const { world, places, problems } = read(['west'], place('B', by('A', 'east', 'to the east')), { ...place('C', by('A', 'east')), where: [by('A', 'east'), { ...by('B', 'north', 'north of it'), distance: 60 }] }, place('D', by('A', 'east'), { by: 'sea' }));
    expect(problems).toEqual([]);
    expect(places.map(({ guess }) => guess)).toEqual([false, false, false, true]);
    expect(world.places[3].at.x).toBeLessThan(0);
  });
});

describe('worldFromAnswer', () => {
  const planned = worldFromAnswer(ANSWER, scope)!;

  it('works out where all is, in kilometres, and what it is like', () => {
    expect(planned.world.places).toEqual([
      { name: 'Harrowgate', at: { x: 0, y: 0 }, kind: 'city', walled: true },
      { name: 'Saltmouth', at: { x: -100, y: 0 }, kind: 'town', bySea: true },
      { name: 'High Pass', at: { x: 100, y: 0 }, kind: 'pass' },
    ]);
    expect(planned.world.grounds).toEqual([
      { at: { x: 0, y: 80 }, radius: 50, cover: { radius: 50, past: [{ x: 0, y: 0 }] }, height: 0.5, moisture: 0.45, temperature: 0.5, fields: 0.95 },
      { at: { x: 100, y: 0 }, radius: 40, cover: { radius: 40, past: [] }, height: 0.95, moisture: 0.06, temperature: 0.42 },
    ]);
    expect(planned.world).toMatchObject({ sea: ['west'], ways: 'tracks', lakes: [{ name: 'Mirror', at: { x: 0, y: -72 }, radius: 12 }] });
  });

  it('has a ship on the water that it is by, and the side of the sea by the harbours and not by that', () => {
    const at = (name: string, kind: string, by: string, direction: string, distance: number) => ({ name, kind, by, about: '', where: [{ from: 'Petrel', direction, heading: direction, said: `${distance} km`, unit: 'km', distance }] });
    const spots = [at('Petrel', 'ship', 'sea', 'here', 0), at('Saltmouth', 'town', 'sea', 'south', 60), at('Reed Landing', 'village', 'lake', 'south', 140), at('The Punt', 'ship', 'lake', 'south', 150), at('The Hulk', 'ship', 'none', 'south', 120)];
    const { world } = worldFromAnswer({ places: spots, lands: [], lakes: [], rivers: [] }, { ...scope, sea: null, lands: [], lakes: [], rivers: [], outside: [], places: spots.map(({ name }) => ({ name, inside: [] })) })!;
    expect(world.places.map(({ kind, bySea, byLake, afloat }) => ({ kind, bySea, byLake, afloat }))).toEqual([{ kind: 'spot', bySea: true, afloat: true }, { kind: 'town', bySea: true }, { kind: 'village', byLake: true }, { kind: 'spot', byLake: true, afloat: true }, { kind: 'spot' }]);
    expect(world.sea).toEqual(['north']);
  });

  it('has a ship on a lake with the lake all around it', () => {
    const at = (name: string, kind: string, by: string, from: string, direction: string, distance: number) => ({ name, kind, by, about: '', where: [{ from, direction, heading: direction, said: `${distance} km`, unit: 'km', distance }] });
    const spots = [at('Reed Landing', 'town', 'lake', 'Reed Landing', 'here', 0), at('The Punt', 'ship', 'lake', 'Mere', 'here', 0)];
    const of = { ...scope, sea: null, lands: [], lakes: ['Mere'], rivers: [], outside: [], places: spots.map(({ name }) => ({ name, inside: [] })) };
    const { world } = worldFromAnswer({ places: spots, lands: [], lakes: [{ name: 'Mere', where: [{ from: 'Reed Landing', direction: 'east', heading: 'east', said: '15 km', unit: 'km', distance: 15 }], radius: 'small' }], rivers: [] }, of)!;
    expect(world.places[1].at).toEqual(world.lakes![0].at);
  });

  it('has a ship that it says is at no water be a spot like others, and so has a table with one', () => {
    const at = (name: string, by: string, distance: number) => ({ name, kind: 'ship', by, about: '', where: [{ from: 'Petrel', direction: distance > 0 ? 'east' : 'here', heading: 'east', said: `${distance} km`, unit: 'km', distance }] });
    const spots = [at('Petrel', 'sea', 0), at('The Long Night', 'none', 60)];
    const of = { ...scope, lands: [], lakes: [], rivers: [], outside: [], places: spots.map(({ name }) => ({ name, inside: [] })) };
    const table = toldFromAnswer({ places: spots, lands: [], lakes: [], rivers: [] }, of)!;
    expect(table.places.map(({ kind, by }) => [kind, by])).toEqual([['ship', 'sea'], ['landmark', 'none']]);
    const { world } = worldFromTold({ ...table, places: table.places.map(place => ({ ...place, kind: 'ship' })) }, of);
    expect(world.places.map(({ kind, afloat }) => [kind, afloat])).toEqual([['spot', true], ['spot', undefined]]);
  });

  it('leads the rivers by what is on the map, into the lake or the sea', () => {
    expect(planned.world.rivers).toEqual([
      { name: 'Harrow', through: [{ x: 100, y: 0 }, { x: 0, y: 0 }], into: 'sea' },
      { name: 'Beck', through: [{ x: 0, y: 80 }, { x: 0, y: -72 }] },
    ]);
    expect(planned.problems).toEqual([{ code: 'unknown-stop', of: 'river', name: 'Harrow' }]);
    expect(worldFromAnswer(ANSWER, { ...scope, outside: ['Oldtown'] })!.problems.map(sentenceOf)).toEqual(['Harrow goes by Oldtown, which is not on the map.']);
  });

  it('tells no name that the scope does not have, whatever a model writes for one', () => {
    const secret = 'the den of the grey hand';
    const from = (name: string, distance: number) => ({ from: name, direction: 'east', unit: 'days_by_ship', distance });
    const places = [{ name: 'Harrowgate', kind: 'town' }, { name: 'Saltmouth', kind: 'town', where: [from(secret, 40), from('Harrowgate', 40)] }, { name: secret, kind: 'town', where: [from('Harrowgate', 40)] }];
    const { world, problems } = worldFromAnswer({ places, rivers: [{ name: 'Harrow', through: ['Harrowgate', secret, 'the hidden door', 'the loose stone'] }, { name: secret, through: ['Harrowgate', 'the hidden door'] }] }, { ...scope, places: scope.places.slice(0, 2), lands: [], lakes: ['Harrow'], rivers: ['Harrow'] })!;
    expect(world.places).toHaveLength(3);
    expect(problems).toEqual([
      { code: 'misread', of: 'place', name: 'Saltmouth', from: 'Harrowgate', distance: 40, unit: 'days_by_ship', taken: 'km' },
      { code: 'unplaced', of: 'lake', name: 'Harrow' },
      { code: 'unknown-stop', of: 'river', name: 'Harrow' },
    ]);
  });

  it('gives back what the map does not show', () => {
    expect(planned.places[0]).toEqual({ name: 'Harrowgate', guess: false, guesses: [], words: {}, about: 'The seat of the duke.', inside: ['The Old School', 'The Docks'] });
    const told = { guess: false, guesses: [], words: {} };
    expect([planned.lands, planned.lakes]).toEqual([[{ name: 'The Downs', ...told }, { name: 'The Teeth', ...told }], [{ name: 'Mirror', ...told }]]);
    expect(planned.outside).toEqual([{ name: 'The Empire', direction: 'northeast' }]);
  });

  it('is a world that a map can be made of', () => {
    const made = worldMap({ world: planned.world, cellSize: 5 });
    expect(made.places).toHaveLength(3);
    expect(made.problems).toEqual([]);
  });

  it('leaves out what it cannot read, and is null without a place', () => {
    const one = worldFromAnswer({ places: [{ name: 'A', kind: 'town' }, { name: '', kind: 'town' }, { name: 'B', kind: 'palace' }, 7], lands: 'none', rivers: [{ name: 'R', through: ['Q'] }, { name: 'S' }], lakes: [{ radius: 3 }] }, scope)!;
    expect(one.world).toMatchObject({ places: [{ name: 'A', at: { x: 0, y: 0 }, kind: 'town' }], grounds: [], rivers: [], lakes: [] });
    for (const bad of [null, [], {}, { places: [] }, { places: [{ name: 'B', kind: 'palace' }] }]) expect(worldFromAnswer(bad, scope)).toBeNull();
  });

  describe('tells what the setting does not say of where a thing is', () => {
    const at = (from: string, heading: string, direction: string, said: string, distance: number) => ({ from, heading, direction, said, unit: 'km', distance });
    const saidOf = (...where: object[]) => {
      const lands = [{ name: 'The Downs', where: [at('Harrowgate', 'to the south', 'south', '80 km', 80)], radius: 30, height: 'flat', cover: 'grass' }];
      const { places } = worldFromAnswer({ places: [{ name: 'Harrowgate', kind: 'town', where: [at('Harrowgate', '', 'here', '', 0)] }, { name: 'Saltmouth', kind: 'town', where }], lands, lakes: [{ name: 'Mirror', where: [at('Harrowgate', 'north', 'north', '60 km', 60)], radius: 12 }] }, scope)!;
      expect(places[0]).toMatchObject({ guess: false, guesses: [], words: {} });
      const { guess, guesses, words } = places[1];
      return [guess, guesses, words];
    };

    it.each([
      ['both said', [at('Harrowgate', 'to the east', 'east', 'forty kilometres', 40)], false, [], { direction: 'to the east', distance: 'forty kilometres' }],
      ['no distance', [at('Harrowgate', 'to the east', 'east', '', 40)], false, ['distance'], { direction: 'to the east' }],
      ['no direction', [at('Harrowgate', '', 'north', '40 km', 40)], true, ['direction'], { distance: '40 km' }],
      ['a distance in place of the direction', [at('Harrowgate', '40 km from Harrowgate', 'unsaid', '40 km', 40)], true, ['direction'], { distance: '40 km' }],
      ['nothing', [at('Harrowgate', '', 'east', '', 40)], true, ['direction', 'distance'], {}],
      ['in a land', [at('The Downs', '', 'here', '', 0)], false, [], {}],
      ['at a lake', [at('Mirror', '', 'north', '', 0)], false, [], {}],
      ['right there without a word', [at('Harrowgate', '', 'here', '', 0)], true, ['direction', 'distance'], {}],
      ['right there in words', [at('Harrowgate', 'at its gates', 'here', '', 0)], false, [], { direction: 'at its gates' }],
      ['the direction from the one, the distance from the other', [at('Harrowgate', 'south', 'south', '', 40), at('The Downs', '', 'unsaid', '40 km', 40)], false, [], { direction: 'south', distance: '40 km' }],
      ['a direction only from the second', [at('Harrowgate', '40 km away', 'unsaid', '40 km', 40), at('The Downs', 'to the north', 'north', '', 40)], false, [], { direction: 'to the north', distance: '40 km' }],
      ['two that cannot both be, of which the second is left out', [at('Harrowgate', '', 'unsaid', '40 km', 40), at('Mirror', 'to the north', 'north', '200 km', 200)], true, ['direction'], { distance: '40 km' }],
      ['right there, by hand', where('Harrowgate', 'here', 0), false, [], {}],
      ['by nothing on the map', [at('Nowhere', 'to the east', 'east', '40 km', 40)], true, ['direction', 'distance'], {}],
    ])('%s', (_, where, ...told) => {
      expect(saidOf(...where)).toEqual(told);
    });
  });

  describe('where a model leaves out how far a thing is', () => {
    const by = (from: string, heading: string, direction: string, distance = 0, said = '') => ({ from, heading, direction, said, unit: 'km', distance });
    const land = (name: string, radius: number, ...where: readonly object[]) => ({ name, where, radius, height: 'flat', cover: 'grass' });
    const tableOf = (places: Readonly<Record<string, readonly object[]>>, ...lands: readonly object[]) => toldFromAnswer({ places: Object.entries(places).map(([name, where]) => ({ name, kind: 'town', where })), lands }, scope)!;
    const relationsOf = (table: ToldWorld, name: string) => [...table.places, ...table.lands].find(thing => thing.name === name)!.where.map(({ from, direction, distance }) => [from, direction, distance]);
    const placedOf = (table: ToldWorld) => {
      const { world, places, lands, problems } = worldFromTold(table, { ...scope, places: table.places.map(({ name }) => ({ name, inside: [] })), lands: table.lands.map(({ name }) => name), lakes: [], rivers: [] });
      return { at: Object.fromEntries(places.map(({ name }, i) => [name, world.places[i].at])), radii: world.grounds!.map(({ radius }) => radius), guesses: Object.fromEntries([...places, ...lands].map(({ name, guesses }) => [name, guesses])), problems };
    };
    const downs = land('The Downs', 30, by('Harrowgate', 'to the south', 'south', 80, '80 km'));

    it('has it on the side that the setting names: as far from a place as is usual, or at the edge of a land that another begins at', () => {
      const table = tableOf({ Harrowgate: [], Saltmouth: [by('Harrowgate', 'to the east', 'east')] }, downs, land('The Fens', 20, by('The Downs', 'west of the Downs', 'west')));
      expect([relationsOf(table, 'Saltmouth'), relationsOf(table, 'The Fens')]).toEqual([[['Harrowgate', 'east', 75]], [['The Downs', 'west', 30]]]);
      expect(placedOf(table)).toMatchObject({ guesses: { Saltmouth: ['distance'], 'The Fens': ['distance'] }, problems: [] });
      const unasked = { from: 'Harrowgate', heading: 'to the east', direction: 'east', unit: 'km', distance: 0 };
      expect(placedOf(tableOf({ Harrowgate: [], Saltmouth: [unasked] })).guesses['Saltmouth']).toEqual(['distance']);
    });

    it('has it on the shore of a lake, on the side that the setting names', () => {
      const answer = { places: [{ name: 'Harrowgate', kind: 'town' }, { name: 'Tower', kind: 'landmark', where: [by('Mirror', 'on the north shore', 'north')] }], lakes: [{ name: 'Mirror', where: [by('Harrowgate', 'to the east', 'east', 2, '2 km')], radius: 15 }] };
      expect(toldFromAnswer(answer, scope)!.places[1].where).toEqual([{ from: 'Mirror', direction: 'north', distance: 0, words: { direction: 'on the north shore', distance: '' } }]);
      const { world, places } = worldFromAnswer(answer, scope)!;
      expect([world.places[1].at, places[1].guesses]).toEqual([{ x: 17, y: -15 }, ['distance']]);
    });

    it('takes a land and a lake of one name for the land, as they are placed', () => {
      const answer = { places: [{ name: 'Harrowgate', kind: 'town' }, { name: 'Mill', kind: 'village', where: [by('Mirror', 'in the north of it', 'north')] }], lands: [land('Mirror', 30, by('Harrowgate', 'to the south', 'south', 80, '80 km'))], lakes: [{ name: 'Mirror', where: [by('Harrowgate', 'to the east', 'east', 2, '2 km')], radius: 15 }] };
      expect(toldFromAnswer(answer, scope)!.places[1].where).toMatchObject([{ from: 'Mirror', direction: 'here', distance: 0 }]);
    });

    it('has a place that is on a side of a land in that, and the land goes no less far for it', () => {
      const { at, radii, problems } = placedOf(tableOf({ Harrowgate: [], Mill: [by('The Downs', 'on its western rim', 'west')] }, downs));
      expect([at['Mill'], radii, problems]).toEqual([{ x: 0, y: 80 }, [30], []]);
    });

    it('has it by the other of two that it is said to be from', () => {
      const around = land('The Downs', 60, by('Harrowgate', 'around it', 'here'));
      const north = [by('Harrowgate', 'to the north', 'north', 20, '20 km'), by('The Downs', 'in the north of the Downs', 'north')];
      const { at, radii, problems } = placedOf(tableOf({ Harrowgate: [], Mill: north }, around, land('The Wood', 15, ...north)));
      expect([at['Mill'], radii, problems]).toEqual([{ x: 0, y: -20 }, [60, 15], []]);
    });

    it('has it right there where the setting names no side, or says that it is', () => {
      const table = tableOf({ Harrowgate: [], Saltmouth: [by('Harrowgate', '', 'east')], Mill: [by('Harrowgate', 'at its gates', 'here')], Inn: [by('Harrowgate', 'to the east', 'east', 0, 'at its gates')] });
      for (const name of ['Saltmouth', 'Mill', 'Inn']) expect(relationsOf(table, name)).toEqual([['Harrowgate', 'here', 0]]);
    });

    it('has a place somewhere around another, as a guess, where the answer has neither a side nor a word', () => {
      const answers = [by('Harrowgate', '', 'unsaid'), by('Harrowgate', 'unsaid', 'unsaid'), { from: 'Harrowgate', direction: 'unsaid', unit: 'km', distance: 0 }];
      for (const untold of answers) {
        const table = tableOf({ Harrowgate: [by('Harrowgate', '', 'here')], Saltmouth: [untold], Mill: [untold] });
        expect(relationsOf(table, 'Saltmouth')).toEqual([['Harrowgate', null, 75]]);
        const { at, guesses, problems } = placedOf(table);
        for (const [one, other] of [['Harrowgate', 'Saltmouth'], ['Harrowgate', 'Mill']]) expect(farFrom(at[one], at[other])).toBeCloseTo(75);
        expect(farFrom(at['Saltmouth'], at['Mill'])).toBeGreaterThan(75);
        expect([guesses['Saltmouth'], guesses['Mill'], problems]).toEqual([['direction', 'distance'], ['direction', 'distance'], []]);
      }
    });

    it('has it right there where that is said without a side', () => {
      const table = tableOf({ Harrowgate: [], Saltmouth: [by('Harrowgate', '', 'here')], Mill: [by('Harrowgate', 'here', 'unsaid')], Inn: [by('Harrowgate', 'in the middle of it', 'unsaid')], Hut: [by('Harrowgate', '', 'unsaid', 0, 'at its gates')] });
      for (const name of ['Saltmouth', 'Mill', 'Inn', 'Hut']) expect(relationsOf(table, name)).toEqual([['Harrowgate', 'here', 0]]);
    });

    it('has a land around the place that it is told of without a side, and a place in such a land', () => {
      const table = tableOf({ Harrowgate: [], Mill: [by('The Downs', '', 'unsaid')] }, land('The Downs', 30, by('Harrowgate', '', 'unsaid')), land('The Fens', 20, by('The Downs', '', 'unsaid')));
      expect(['The Downs', 'Mill', 'The Fens'].map(name => relationsOf(table, name))).toEqual([[['Harrowgate', 'here', 0]], [['The Downs', 'here', 0]], [['The Downs', null, 30]]]);
    });

    it('has a place at the lake that it is told of without a side, and a lake that is told of so somewhere around the place', () => {
      const answer = { places: [{ name: 'Harrowgate', kind: 'town' }, { name: 'Tower', kind: 'landmark', where: [by('Mirror', '', 'unsaid')] }], lakes: [{ name: 'Mirror', where: [by('Harrowgate', '', 'unsaid')], radius: 15 }] };
      const { places, lakes } = toldFromAnswer(answer, scope)!;
      expect([places[1], lakes[0]].map(({ where: [{ direction, distance }] }) => [direction, distance])).toEqual([['here', 0], [null, 75]]);
    });

    it('does not have the first place at one that has words for where it is from it, or at what it has words for itself', () => {
      const first = tableOf({ Harrowgate: [by('Saltmouth', '', 'here')], Saltmouth: [by('Harrowgate', 'to the east', 'east', 40)] });
      expect([relationsOf(first, 'Harrowgate'), placedOf(first).at]).toEqual([[], { Harrowgate: { x: 0, y: 0 }, Saltmouth: { x: 40, y: 0 } }]);
      const volcano = tableOf({ Harrowgate: [by('The Downs', 'to the north', 'north', 10)], Mill: [by('The Downs', 'to the south', 'south', 10)] }, land('The Downs', 5, by('Harrowgate', '', 'unsaid')));
      expect([relationsOf(volcano, 'The Downs'), placedOf(volcano).at]).toEqual([[], { Harrowgate: { x: 0, y: -10 }, Mill: { x: 0, y: 10 } }]);
    });

    it('has it there all the same where nothing else would tell where it is, or the other says no more, or it has words for that', () => {
      const others = { Harrowgate: [], Mill: [by('Harrowgate', 'to the east', 'east', 40), by('Saltmouth', 'to the north', 'north', 10)], Saltmouth: [by('Mill', '', 'here')] };
      expect(relationsOf(tableOf(others), 'Saltmouth')).toEqual([['Mill', 'here', 0]]);
      for (const [heading, back] of [['', ''], ['beside it', 'to the east']]) expect(relationsOf(tableOf({ Harrowgate: [by('Saltmouth', heading, 'here')], Saltmouth: [by('Harrowgate', back, 'east', 40)] }), 'Harrowgate')).toHaveLength(1);
    });
  });

  describe('has a land go', () => {
    const harrowgate = { name: 'Harrowgate', kind: 'town', where: where('Harrowgate', 'here', 0) };
    const landOf = (radius: number, places: object[], island = false) => worldFromAnswer({ places: [harrowgate, ...places], lands: [{ name: 'The Downs', where: where('Harrowgate', 'south', 100), radius, height: 'flat', cover: 'grass', island }] }, scope)!.world.grounds![0];
    const radiusOf = (...args: Parameters<typeof landOf>) => landOf(...args).radius;
    const place = (name: string, from: string, direction: string, distance: number, more = {}) => ({ name, kind: 'village', where: [{ ...where(from, direction, distance)[0], ...more }] });

    it('no farther than half of the map, however far is written, which the schema leaves room for', () => {
      const { lands, lakes } = (worldPrompt(scope).schema as { properties: Record<'lands' | 'lakes', { items: { properties: object } }> }).properties;
      for (const { items } of [lands, lakes]) expect(items.properties).toMatchObject({ radius: { type: 'integer', minimum: 1, maximum: 999_999_999 } });
      const [land, lake] = [120_000, 999_999_999].map(radius => ({ name: `Vast ${radius}`, where: where('Harrowgate', 'south', 100), radius, height: 'flat', cover: 'grass' }));
      const told = toldFromAnswer({ places: [harrowgate], lands: [land], lakes: [lake] }, scope)!;
      expect([...told.lands, ...told.lakes].map(({ radius }) => radius)).toEqual([scope.across / 2, scope.across / 2]);
    });

    it('with what it is like as far as it is said to, past the places that are not in it, and over all that are', () => {
      expect(landOf(120, []).cover).toEqual({ radius: 120, past: [{ x: 0, y: 0 }] });
      expect(landOf(20, [place('Saltmouth', 'The Downs', 'east', 41)]).cover).toEqual({ radius: 20, past: [] });
      expect(landOf(120, [place('Saltmouth', 'The Downs', 'east', 40), place('High Pass', 'The Downs', 'here', 0)]).cover).toEqual({ radius: 120, past: [{ x: 0, y: 0 }, { x: 40, y: 100 }] });
      const wide = landOf(50, [place('Saltmouth', 'The Downs', 'east', 60, { heading: '', said: '' })]).cover!;
      expect([wide.radius, wide.past]).toEqual([expect.closeTo(69), [{ x: 0, y: 0 }]]);
      expect(landOf(120, [], true).cover).toBeUndefined();
    });

    it('not over a place that is not in it, but to no less than a small one', () => {
      expect([radiusOf(120, []), radiusOf(50, []), radiusOf(5, [])]).toEqual([80, 50, 5]);
      expect(radiusOf(120, [place('Saltmouth', 'The Downs', 'east', 40)])).toBe(32);
      expect(radiusOf(120, [place('Saltmouth', 'The Downs', 'east', 4)])).toBe(15);
    });

    it('past what is in it, be that in something that is in it, or made up from it, or at the place that it is at', () => {
      expect(radiusOf(120, [place('High Pass', 'The Downs', 'here', 0), place('Saltmouth', 'High Pass', 'here', 0)])).toBe(80);
      expect(radiusOf(120, [place('Saltmouth', 'The Downs', 'east', 40, { heading: '', said: '' })])).toBe(80);
      expect(radiusOf(120, [place('Saltmouth', 'The Downs', 'east', 40, { heading: '', said: '' }), place('High Pass', 'The Downs', 'west', 41)])).toBeCloseTo(46);
      const atPlace = { name: 'The Downs', where: where('High Pass', 'here', 0), radius: 120, height: 'flat', cover: 'grass' };
      const places = [harrowgate, place('High Pass', 'Harrowgate', 'south', 100), place('Saltmouth', 'High Pass', 'here', 0)];
      expect(worldFromAnswer({ places, lands: [atPlace] }, scope)!.world.grounds![0].radius).toBe(80);
    });

    it('as far as its size is on this map, where the table has that for a number', () => {
      const landsOf = (radius: unknown, across: number, island: boolean) => {
        const told = toldFromAnswer({ places: [harrowgate, place('Saltmouth', 'The Downs', 'east', 25)], lands: [{ name: 'The Downs', where: where('Harrowgate', 'south', 100), height: 'flat', cover: 'grass', island }] }, scope)!;
        const { world: { grounds }, problems } = worldFromTold({ ...told, lands: [{ ...told.lands[0], radius: radius as ToldLand['radius'] }] }, { ...scope, across });
        return { grounds, sizes: problems.filter(({ code }) => code === 'unknown-size') };
      };
      const radii = (['small', 'medium', 'large'] as const).map(size => [300, 400].map(across => landRadius(size, across)));
      expect(radii).toEqual([[15, 20], [36, 48], [60, 80]]);
      for (const [i, size] of ['small', 'medium', 'large'].entries()) for (const [j, across] of [300, 400].entries()) for (const island of [false, true]) expect(landsOf(size, across, island)).toEqual(landsOf(radii[i][j], across, island));
      expect(landsOf('large', 300, true).grounds![0].radius).toBe(60);
      expect(landsOf('large', 300, false).grounds![0].radius).toBe(20);
      expect(landRadius(7, 300)).toBe(7);
      for (const wrong of ['huge', 'toString', null, undefined]) {
        expect(landRadius(wrong as unknown as ToldLand['radius'], 300)).toBe(36);
        expect(landsOf(wrong, 300, true)).toEqual({ ...landsOf('medium', 300, true), sizes: [{ code: 'unknown-size', of: 'land', name: 'The Downs', taken: 'medium' }] });
      }
    });

    it('as far as it was said to where it is an island', () => {
      expect(radiusOf(120, [place('Saltmouth', 'The Downs', 'east', 40)], true)).toBe(120);
    });
  });

  describe('with points that are known', () => {
    const by = (from: string, direction: string, distance: number, more = {}) => ({ from, heading: direction === 'here' ? '' : direction, direction, said: distance > 0 ? `${distance} km` : '', unit: 'km', distance, ...more });
    const place = (name: string, ...where: object[]) => ({ name, kind: 'village', where });
    const answer = {
      places: [place('Harrowgate', by('Harrowgate', 'here', 0)), place('Saltmouth', by('Harrowgate', 'west', 100)), place('Mill', by('Saltmouth', 'north', 10)), place('Inn', by('Harrowgate', 'unsaid', 40, { heading: '' })), place('Hut', by('The Downs', 'here', 0))],
      lands: [{ name: 'The Downs', where: [by('Harrowgate', 'south', 80)], radius: 60, height: 'flat', cover: 'grass' }],
      lakes: [{ name: 'Mirror', where: [by('Harrowgate', 'north', 60)], radius: 12 }],
    };
    const asked: PlannedScope = { ...scope, lands: ['The Downs'], places: answer.places.map(({ name }) => ({ name, inside: [] })), rivers: [] };
    type Points = Record<string, { x: number; y: number }>;
    const said = toldFromAnswer(answer, asked)!;
    const read = (known: Points = {}, from: ToldWorld = said) => {
      const told = worldFromTold(from, asked, new Map(Object.entries(known)));
      const { places, grounds, lakes } = told.world;
      return { told, at: Object.fromEntries([...told.places.map(({ name }, i) => [name, places[i].at]), ...told.lands.map(({ name }, i) => [name, grounds![i].at]), ...told.lakes.map(({ name }, i) => [name, lakes![i].at])]) as Points };
    };
    const first = read();

    it('has them there, and what is placed by them goes along, while all else that has its point stays', () => {
      const { Mill, ...others } = first.at;
      const { told, at } = read({ ...others, Saltmouth: { x: -70, y: 50 } });
      expect(Mill).toEqual({ x: -100, y: -10 });
      expect(at).toEqual({ ...others, Saltmouth: { x: -70, y: 50 }, Mill: { x: -70, y: 40 } });
      expect(told.problems).toEqual([{ code: 'not-as-said', of: 'place', name: 'Saltmouth', from: 'Harrowgate' }]);
      expect([told.places, told.lands, told.lakes]).toEqual([first.told.places, first.told.lands, first.told.lakes]);
    });

    it('is the same world, without a word, where one or all are where they were', () => {
      expect(read(first.at).told).toEqual(first.told);
      for (const [name, at] of Object.entries(first.at)) expect(read({ [name]: at }).told, name).toEqual(first.told);
    });

    it('has the first place where it is said to be once all that it is said to be from is known', () => {
      const corrected = { ...said, places: said.places.map(one => (one.name === 'Harrowgate' ? { ...one, where: [{ from: 'Saltmouth', direction: 'north' as const, distance: 50 }] } : one)) };
      const others = Object.fromEntries(Object.entries(first.at).filter(([name]) => name !== 'Harrowgate'));
      const { told, at } = read(others, corrected);
      expect(at).toEqual({ ...others, Harrowgate: { x: -100, y: -50 } });
      expect(told.problems.map(({ code, name }) => [code, name])).toContainEqual(['not-as-said', 'Saltmouth']);
      expect(read({}, corrected).told.problems).toEqual([{ code: 'not-as-said', of: 'place', name: 'Harrowgate', from: 'Saltmouth' }]);
    });

    it('places what a player added or changed, of which the setting has no words, as it does the rest', () => {
      const [, saltmouth] = said.places;
      const added = { name: 'Ford', kind: 'village' as const, by: 'river' as const, about: '', where: [{ from: 'Mill', direction: 'east' as const, distance: 25 }] };
      const changed = { ...said, places: [...said.places.map(one => (one === saltmouth ? { ...one, where: [{ from: 'Harrowgate', direction: 'south' as const, distance: 60 }] } : one)), added] };
      const { told, at } = read({}, changed);
      expect([at['Saltmouth'], at['Mill'], at['Ford']]).toEqual([{ x: 0, y: 60 }, { x: 0, y: 50 }, { x: 25, y: 50 }]);
      expect(told.places.map(({ guess }) => guess)).toEqual([...first.told.places.map(({ guess }) => guess), false]);
      expect(told.problems).toEqual([]);
    });

    it('has all go along with the first place but what has a point', () => {
      const { at } = read({ Harrowgate: { x: 20, y: 0 }, Mirror: first.at['Mirror'] });
      expect([at['Saltmouth'], at['The Downs'], at['Mirror']]).toEqual([{ x: -80, y: 0 }, { x: 20, y: 80 }, { x: 0, y: -72 }]);
    });

    it('tells of a land or a lake too, and only of what the setting has words for', () => {
      const { told } = read({ 'The Downs': { x: 0, y: -90 }, Mirror: { x: 0, y: -62 }, Inn: { x: 40, y: 0 }, Hut: { x: 90, y: 90 } });
      expect(told.problems).toEqual([{ code: 'not-as-said', of: 'place', name: 'Hut', from: 'The Downs' }, { code: 'not-as-said', of: 'land', name: 'The Downs', from: 'Harrowgate' }]);
      expect(read({ Inn: { x: 90, y: 0 } }).told.problems).toEqual([{ code: 'not-as-said', of: 'place', name: 'Inn', from: 'Harrowgate' }]);
    });

    it('does not make a land larger that a place was taken out of', () => {
      const near = place('Farm', by('The Downs', 'east', 30));
      const radiusOf = (known?: Points) => read(known, toldFromAnswer({ ...answer, places: [...answer.places, near] }, asked)!).told.world.grounds![0].radius;
      expect([radiusOf(), radiusOf({ Hut: { x: 0, y: -100 } })]).toEqual([24, 24]);
      // Nor one of which the setting only does not say where in it, nor one that is in another place there.
      const unsaid = by('The Downs', 'unsaid', 10, { heading: '', said: '' });
      for (const places of [[place('Harrowgate'), place('Hut', unsaid), near], [place('Harrowgate'), place('Barn', by('The Downs', 'here', 0)), place('Hut', by('Barn', 'here', 0)), near]]) {
        const table = toldFromAnswer({ ...answer, places }, asked)!;
        const { told, at } = read({}, table);
        expect(read({ ...at, Hut: { x: 0, y: -100 } }, table).told.world.grounds![0].radius).toBe(told.world.grounds![0].radius);
      }
    });

    it('leaves a harbour on an island where it was put', () => {
      const isle = { places: [{ ...place('Harrowgate', by('Harrowgate', 'here', 0)), by: 'sea' }, { ...place('Saltmouth', by('The Downs', 'here', 0)), by: 'sea' }], lands: [{ ...answer.lands[0], island: true }] };
      const at = { x: 5, y: 78 };
      const islands = toldFromAnswer(isle, asked)!;
      expect(read({ Saltmouth: at }, islands).at['Saltmouth']).toEqual(at);
      expect(read({}, islands).at['Saltmouth']).not.toEqual(at);
    });

    it('has nothing change for things that are where they were, on an island, at odds or all in one place', () => {
      const port = { ...place('Port', by('Harrowgate', 'west', 10)), by: 'sea' };
      const isle = { ...answer.lands[0], where: [by('Harrowgate', 'here', 0)], island: true };
      const worlds = [
        { places: [{ ...place('Harrowgate'), by: 'sea' }, port, place('Mill', by('Port', 'north', 10))], lands: [isle] },
        { places: [place('Harrowgate'), port, place('Mill', by('Port', 'north', 10))], lands: [isle] },
        { places: [place('Harrowgate'), place('Saltmouth', by('Harrowgate', 'west', 100)), place('Inn', by('Harrowgate', 'unsaid', 40, { heading: '' }), by('Saltmouth', 'north', 250))] },
        { places: [place('Harrowgate'), place('Mill'), place('Hut', by('Harrowgate', 'north', 900))], lakes: [{ name: 'Mill', where: [by('Harrowgate', 'west', 90)], radius: 12 }] },
      ];
      for (const [i, one] of worlds.entries()) {
        const table = toldFromAnswer(one, asked)!;
        const { told } = read({}, table);
        const all = [...told.places.map(({ name }, i) => [name, told.world.places[i].at] as const), ...told.lands.map(({ name }, i) => [name, told.world.grounds![i].at] as const)];
        expect(read(Object.fromEntries(all), table).told, `all of ${i}`).toEqual(told);
        for (const [name, at] of all) expect(read({ [name]: at }, table).told, `${name} of ${i}`).toEqual(told);
      }
    });

    it('has what is by nothing, and what is far off, go along with the first place', () => {
      const table = toldFromAnswer({ places: [place('Harrowgate'), place('Inn')], lakes: [{ name: 'Mirror', where: [by('Harrowgate', 'west', 250)], radius: 12 }] }, asked)!;
      const { at } = read({}, table);
      const { told, at: along } = read({ Harrowgate: { x: -100, y: 0 } }, table);
      expect(along).toEqual({ Harrowgate: { x: -100, y: 0 }, Inn: { x: at['Inn'].x - 100, y: at['Inn'].y }, Mirror: { x: -362, y: 0 } });
      expect(told.outside).toEqual([]);
    });

    it('has a place that is known on the map, however far it is said to be', () => {
      const table = toldFromAnswer({ places: [place('Harrowgate'), place('Inn', by('Harrowgate', 'west', 1)), place('Saltmouth', by('Inn', 'west', 850))] }, asked)!;
      expect(read({}, table).told.problems.filter(({ code }) => code === 'too-far').map(({ name }) => name)).toEqual(['Saltmouth']);
      const { told } = read({ Harrowgate: { x: 100, y: 0 }, Saltmouth: { x: -851, y: 0 } }, table);
      expect(told.world.places[2].at).toEqual({ x: -851, y: 0 });
      expect(told.problems.map(({ code }) => code)).not.toContain('too-far');
    });

    it('has the point of a name that two things have for the first of them alone', () => {
      const table = toldFromAnswer({ places: [place('Harrowgate'), place('Harrow', by('Harrowgate', 'west', 100))], lands: [{ ...answer.lands[0], name: 'Harrow', where: [by('Harrowgate', 'west', 130)] }] }, asked)!;
      const { world } = read({ Harrow: { x: -90, y: 0 } }, table).told;
      expect([world.places[1].at, world.grounds![0].at]).toEqual([{ x: -90, y: 0 }, { x: -130, y: 0 }]);
    });
  });

  it('counts from the land in the middle where the only place is on one side of it', () => {
    const land = (name: string, direction: string) => ({ name, where: where('The Plain', direction, direction === 'here' ? 0 : 80), radius: 30, height: 'flat', cover: 'grass' });
    const { world, problems } = worldFromAnswer({ places: [{ name: 'Tower', kind: 'castle', where: where('The Plain', 'east', 90) }], lands: [land('The Moor', 'north'), land('The Plain', 'here')] }, { ...scope, lands: ['The Moor', 'The Plain'], places: [{ name: 'Tower', inside: [] }], lakes: [], rivers: [] })!;
    expect([world.places[0].at, ...world.grounds!.map(({ at }) => at)]).toEqual([{ x: 90, y: 0 }, { x: 0, y: -80 }, { x: 0, y: 0 }]);
    expect(problems).toEqual([]);
  });

  it('does not count from a land that nothing is placed by', () => {
    const land = (name: string, from: string) => ({ name, where: where(from, 'here', 0), radius: 30, height: 'flat', cover: 'grass' });
    const read = (tower: object, ...lands: object[]) => {
      const { world, places, problems } = worldFromAnswer({ places: [{ name: 'Tower', kind: 'castle', where: tower }], lands }, { ...scope, lands: ['The Moor', 'The Plain'], places: [{ name: 'Tower', inside: [] }], lakes: [], rivers: [] })!;
      return [world.places[0].at, places[0].guess, problems.map(({ code, name }) => `${code} ${name}`)];
    };
    expect(read(where('The Plain', 'east', 90), land('The Moor', 'The Moor'), land('The Plain', 'The Plain'))).toEqual([{ x: 90, y: 0 }, false, ['unconnected The Moor']]);
    expect(read(where('The Plain', 'here', 0), land('The Plain', 'Tower'), land('The Moor', 'The Moor'))).toEqual([{ x: 0, y: 0 }, false, ['unconnected The Moor']]);
  });

  it('has a manor as that, and a large building of any sort as a castle', () => {
    const kinds = ['castle', 'manor', 'large_building'];
    const asked = { ...scope, places: ['Harrowgate', ...kinds].map(name => ({ name, inside: [] })), lands: [], rivers: [], lakes: [] };
    const told = toldFromAnswer({ places: [{ name: 'Harrowgate', kind: 'town' }, ...kinds.map((kind, i) => ({ name: kind, kind, where: where('Harrowgate', 'east', 10 * i + 10) }))] }, asked)!;
    expect(told.places.map(({ kind }) => kind)).toEqual(['town', ...kinds]);
    expect(worldFromTold(told, asked).world.places.map(({ kind }) => kind)).toEqual(['town', 'castle', 'manor', 'castle']);
  });

  it('has a bridge of each size, and a ferry as a spot', () => {
    const kinds = ['footbridge', 'bridge', 'great_bridge', 'ferry'];
    const asked = { ...scope, places: ['Harrowgate', ...kinds].map(name => ({ name, inside: [] })), lands: [], rivers: [], lakes: [] };
    const told = toldFromAnswer({ places: [{ name: 'Harrowgate', kind: 'town' }, ...kinds.map((kind, i) => ({ name: kind, kind, where: where('Harrowgate', 'east', 10 * i + 10) }))] }, asked)!;
    expect(told.places.map(({ kind }) => kind)).toEqual(['town', ...kinds]);
    const { places } = worldFromTold(told, asked).world;
    expect(places.map(({ kind, size }) => [kind, size])).toEqual([['town', undefined], ['bridge', 'small'], ['bridge', 'normal'], ['bridge', 'large'], ['spot', undefined]]);
    expect(places.map(place => 'size' in place)).toEqual([false, true, true, true, false]);
  });

  describe('has water between an island and land that is as large', () => {
    const land = (name: string, relation: object[], radius: number, more = {}) => ({ name, where: relation, radius, height: 'flat', cover: 'grass', ...more });
    const guessed = { heading: '', said: '' };
    const by = (from: string, direction: string, distance: number, more: object = guessed) => [{ ...where(from, direction, distance)[0], ...more }];
    const asked = { ...scope, lands: ['The Downs', 'The Bar'], places: ['Harrowgate', 'Salthouse', 'Mill'].map(name => ({ name, inside: [] })), rivers: [], lakes: [] };
    const tableOf = (bar: object, downs = 60) => toldFromAnswer({
      places: [{ name: 'Harrowgate', kind: 'town' }, { name: 'Salthouse', kind: 'landmark', where: by('The Bar', 'here', 0) }, { name: 'Mill', kind: 'village', where: by('Harrowgate', 'north', 60, {}) }],
      lands: [land('The Downs', by('Harrowgate', 'here', 0), downs), bar],
    }, asked)!;
    const read = (table: ToldWorld, known?: Parameters<typeof worldFromTold>[2]) => {
      const told = worldFromTold(table, asked, known);
      return { told, bar: told.world.grounds![1], downs: told.world.grounds![0], codes: told.problems.map(({ code }) => code) };
    };

    it('which makes it smaller, where it has room for that', () => {
      const { bar, codes } = read(tableOf(land('The Bar', by('The Downs', 'south', 90), 100, { island: true }), 100));
      expect([bar.at, bar.radius, codes]).toEqual([{ x: 0, y: 90 }, 21, []]);
    });

    it('and farther out with all that is on it, where its distance is a guess', () => {
      const table = tableOf(land('The Bar', by('The Downs', 'southwest', 30, { heading: 'outside the harbour', said: '' }), 45, { island: true }));
      const { told, bar, downs, codes } = read(table);
      expect(codes).toEqual([]);
      expect(Math.round(bar.radius / 5) * 5).toBe(15);
      expect(farFrom(bar.at, downs.at)).toBeGreaterThanOrEqual(downs.radius + 2 * bar.radius);
      expect(bar.at.x).toBeCloseTo(-bar.at.y);
      expect(told.world.places[1].at).toEqual(bar.at);
      const known = new Map([['Harrowgate', told.world.places[0].at], ['Salthouse', told.world.places[1].at], ['Mill', told.world.places[2].at], ['The Downs', downs.at], ['The Bar', bar.at]]);
      expect(read(table, known).told).toEqual(told);
      for (const name of known.keys()) expect(read(table, new Map([...known].filter(([other]) => other !== name))).told, `all but ${name}`).toEqual(told);
      const inn = { name: 'Inn', kind: 'village' as const, by: 'none' as const, about: '', where: [{ from: 'Harrowgate', direction: 'east' as const, distance: 20 }] };
      expect(read({ ...table, places: [...table.places, inn] }, known).bar).toMatchObject({ at: bar.at, radius: 15 });
      for (let seed = 0; seed < 4; seed++) {
        const { map, grounds } = worldMap({ world: told.world, cellSize: 5, seed });
        const reached = new Set([grounds[1]]);
        for (const cell of reached) for (const next of neighborsOf(map, cell)) if (map.looks[map.cells[next]] !== 'sea') reached.add(next);
        expect(reached.has(grounds[0]), `seed ${seed}`).toBe(false);
      }
    });

    it('or tells of it, where the setting says how far it is or a player has put it there', () => {
      const table = tableOf(land('The Bar', by('The Downs', 'southwest', 30, { heading: 'southwest', said: '30 km' }), 45, { island: true }));
      const { told, bar } = read(table);
      expect(farFrom(bar.at, { x: 0, y: 0 })).toBeCloseTo(30);
      expect(told.problems).toEqual([{ code: 'no-strait', of: 'land', name: 'The Bar', from: 'The Downs' }]);
      const guess = tableOf(land('The Bar', by('The Downs', 'southwest', 30), 45, { island: true }));
      expect(read(guess, new Map([['The Bar', { x: -20, y: 20 }]])).codes).toEqual(['no-strait']);
    });

    it('and between it and other land on its way out', () => {
      const moor = toldFromAnswer({ places: [{ name: 'Harrowgate', kind: 'town' }], lands: [land('The Moor', by('Harrowgate', 'southwest', 85, { heading: 'southwest', said: '85 km' }), 30)] }, asked)!.lands[0];
      const table = tableOf(land('The Bar', by('The Downs', 'southwest', 30), 45, { island: true }));
      const { told, bar, codes } = read({ ...table, lands: [...table.lands, moor] });
      const other = told.world.grounds![2];
      expect(codes).toEqual([]);
      expect(farFrom(bar.at, other.at)).toBeGreaterThan(bar.radius + other.radius);
    });

    it('also where it is on a side of a place in that land', () => {
      const table = tableOf(land('The Bar', by('Harrowgate', 'southwest', 30), 45, { island: true }));
      expect(farFrom(read(table).bar.at, { x: 0, y: 0 })).toBeGreaterThan(60);
    });

    it('but not where the land may be a part of it: smaller, as large where it is not off that itself, placed by it, or what it is in', () => {
      for (const table of [
        tableOf(land('The Bar', by('The Downs', 'southwest', 30), 90, { island: true })),
        tableOf(land('The Bar', by('Harrowgate', 'north', 20), 60, { island: true })),
        tableOf(land('The Bar', by('The Downs', 'here', 0), 45, { island: true })),
        { ...tableOf(land('The Bar', by('Harrowgate', 'southwest', 30), 45, { island: true })), lands: toldFromAnswer({ places: [{ name: 'Harrowgate', kind: 'town' }], lands: [land('The Downs', by('The Bar', 'north', 30), 60), land('The Bar', by('Harrowgate', 'southwest', 30), 45, { island: true })] }, asked)!.lands },
      ]) {
        const { bar, codes } = read(table);
        expect([bar.radius, codes]).toEqual([table.lands[1].radius, []]);
      }
    });
  });

  it('has the sea between islands, unless there is to be none', () => {
    const land = (name: string, direction: string, distance: number, radius: number) => ({ name, where: where('Harrowgate', direction, distance), radius, height: 'flat', cover: 'grass', island: true });
    const answer = { ...ANSWER, lands: [land('The Downs', 'here', 0, 150), land('The Teeth', 'east', 100, 30)], places: ANSWER.places.map(place => ({ ...place, by: 'sea' })) };
    const { world } = worldFromAnswer(answer, scope)!;
    expect(world.grounds!.map(({ island, radius }) => [island, radius])).toEqual([[true, 40], [true, 30]]);
    expect(world.places[0].at).toEqual({ x: 0, y: 0 });
    expect(world.grounds![0].at).toEqual({ x: 0, y: -34 });
    expect(worldFromAnswer(answer, { ...scope, sea: [] })!.world.grounds!.map(({ island, radius }) => [island, radius])).toEqual([[undefined, 80], [undefined, 30]]);
  });

  it('takes one answer for each name, and says which names have none', () => {
    const [first, second] = ANSWER.places;
    const { world, problems } = worldFromAnswer({ ...ANSWER, places: [first, second, { ...second, kind: 'castle' }] }, { ...scope, lakes: ['Mirror', 'Tarn'] })!;
    expect(world.places.map(({ name, kind }) => [name, kind])).toEqual([['Harrowgate', 'city'], ['Saltmouth', 'town']]);
    expect(problems.slice(0, 2).map(sentenceOf)).toEqual(['Nothing says where High Pass is, so it is not on the map.', 'Nothing says where Tarn is, so it is not on the map.']);
  });

  it('has the sea on the open side of its harbours where nobody says on which, and none where there is to be none', () => {
    const { world } = worldFromAnswer(ANSWER, { ...scope, sea: null })!;
    expect(world.sea).toEqual(['west']);
    expect(world.rivers![0]).toHaveProperty('into', 'sea');
    const inland = worldFromAnswer({ ...ANSWER, places: ANSWER.places.map(place => ({ ...place, by: 'none' })) }, { ...scope, sea: null })!;
    for (const { world: { sea, rivers } } of [inland, worldFromAnswer(ANSWER, { ...scope, sea: [] })!]) {
      expect(sea).toEqual([]);
      expect(rivers![0]).toHaveProperty('into', 'edge');
    }
  });

  it('takes a distance in a unit that puts it far off the map for one in kilometres where that number would do, and says so', () => {
    const farFromA = (distance: number, unit: string, more: Partial<PlannedScope> = {}) => {
      const { world, problems } = worldFromAnswer({ places: [{ name: 'A', kind: 'town' }, { name: 'B', kind: 'town', where: where('A', 'east', distance, unit) }] }, { ...scope, lands: [], lakes: [], rivers: [], places: [{ name: 'A', inside: [] }, { name: 'B', inside: [] }], ...more })!;
      return [Math.round(world.places[1].at.x), ...problems.map(sentenceOf)];
    };
    expect(farFromA(120, 'days_by_carriage')).toEqual([120, 'B would be far off the map at 120 days by carriage from A, so that is taken for 120 km.']);
    expect(farFromA(3, 'days_by_carriage')).toEqual([120]);
    expect(farFromA(0.5, 'days_on_horseback')).toEqual([25]);
    expect(farFromA(4, 'days_on_horseback', { across: 200 })).toEqual([200]);
    expect(farFromA(5, 'minutes_on_foot', { across: 900, unit: 'm' })).toEqual([400]);
    expect(farFromA(2, 'km', { across: 2000, unit: 'm' })).toEqual([2000]);
    for (const none of [JSON.parse('1e999') as number, 1e10]) expect(farFromA(none, 'km')).toEqual([expect.any(Number), 'Nothing says where B is from anything else on the map.']);
  });

  it('takes a distance in the words of the setting at its word, however far that is', () => {
    const { outside, problems } = worldFromAnswer({ places: [{ name: 'A', kind: 'town' }, { name: 'B', kind: 'town', where: [{ from: 'A', heading: 'east', direction: 'east', said: '40 days on horseback', unit: 'days_on_horseback', distance: 40 }] }] }, { ...scope, lands: [], lakes: [], rivers: [], places: [{ name: 'A', inside: [] }, { name: 'B', inside: [] }] })!;
    expect([outside, problems.map(({ code }) => code)]).toEqual([[{ name: 'B', direction: 'east', at: { x: 2000, y: 0 } }], ['too-far']]);
  });

  it('takes the number in the words of the setting where the one beside them is that one worked out, and the unit is not', () => {
    const farFromA = (said: string, distance: number, unit: string, across = 300) => {
      const { world, problems } = worldFromAnswer({ places: [{ name: 'A', kind: 'town' }, { name: 'B', kind: 'town', where: [{ from: 'A', direction: 'east', said, unit, distance }] }] }, { ...scope, across, lands: [], lakes: [], rivers: [], places: [{ name: 'A', inside: [] }, { name: 'B', inside: [] }] })!;
      expect(problems).toEqual([]);
      return Math.round(world.places[1].at.x * 10) / 10;
    };
    expect([farFromA('二百四十里', 120, 'li'), farFromA('25 miles', 40.2, 'miles'), farFromA('12 km', 12000, 'km'), farFromA('300 metres', 0.3, 'm')]).toEqual([120, 40, 12, 0.3]);
    expect([farFromA('二百四十里', 240, 'li'), farFromA('20 versts', 21.3, 'km'), farFromA('a 3 hour drive', 210, 'km'), farFromA('5 miles and a half', 5.5, 'miles')]).toEqual([120, 21.3, 210, 8.8]);
    expect([farFromA('一日', 40, 'days_on_horseback'), farFromA('半日', 20, 'days_on_horseback'), farFromA('歩いて二日', 50, 'days_on_foot'), farFromA('5 minutes on foot', 350, 'minutes_on_foot')]).toEqual([50, 25, 60, 0.4]);
    expect([farFromA("40 days' ride", 40, 'days_on_horseback', 5000), farFromA("forty days' ride", 40, 'days_on_horseback', 5000)]).toEqual([2000, 2000]);
    expect([farFromA('步行半小時', 30, 'minutes_on_foot'), farFromA('1 hour on foot', 60, 'minutes_on_foot'), farFromA('馬車一個月', 30, 'days_by_carriage', 5000)]).toEqual([2.4, 4.8, 1200]);
    expect([farFromA('四日', 4, 'days_on_horseback'), farFromA('2 days', 2, 'days_on_foot'), farFromA('25 miles', 32, 'miles')]).toEqual([200, 60, 51.2]);
    expect([farFromA('三四十里', 20, 'li'), farFromA('10-12 miles', 17.6, 'miles'), farFromA('half a day', 0.5, 'days_on_foot'), farFromA('ten miles', 16, 'miles')]).toEqual([10, 28.2, 15, 25.6]);
  });

  it('takes a direction without the words for it for a guess, and no place beside another for one at a distance from it', () => {
    const at = (heading: string, direction: string, said: string, distance: number) => {
      const { world, places, problems } = worldFromAnswer({ places: [{ name: 'A', kind: 'town' }, { name: 'B', kind: 'town', where: [{ from: 'A', heading, direction, said, unit: 'km', distance }] }] }, { ...scope, lands: [], lakes: [], rivers: [], places: [{ name: 'A', inside: [] }, { name: 'B', inside: [] }] })!;
      expect([problems, places[1].guess]).toEqual([[], ['', 'here', 'None', 'unsaid'].includes(heading.trim())]);
      return world.places[1].at;
    };
    expect(at('to the east', 'east', '80 km', 80)).toEqual({ x: 80, y: 0 });
    const open = at('', 'unsaid', '80 km', 80);
    expect(farFrom(open, { x: 0, y: 0 })).toBeCloseTo(80);
    expect(at('', 'here', '80 km', 80)).toEqual(open);
    expect(['', ' ', 'here', 'None', 'unsaid'].map(heading => at(heading, 'east', '80 km', 80))).toEqual(Array(5).fill({ x: 80, y: 0 }));
    expect([at('', 'here', '', 5), at('in it', 'here', '', 0)]).toEqual([{ x: 0, y: 0 }, { x: 0, y: 0 }]);
  });

  it('goes by one relation from each other thing, by that with the words of the setting', () => {
    const to = (from: string, direction: string, distance: unknown, said = '', heading = said && direction) => ({ from, heading, direction, said, unit: 'km', distance });
    const read = (...where: object[]) => worldFromAnswer({ places: [{ name: 'A', kind: 'town', where: [to('A', 'north', 0), to('A', 'south', 0)] }, { name: 'B', kind: 'town', where }] }, { ...scope, lands: [], lakes: [], rivers: [], places: [{ name: 'A', inside: [] }, { name: 'B', inside: [] }] })!;
    for (const [where, at] of [[[to('A', 'south', 0), to('A', 'east', 90, '90 km')], { x: 90, y: 0 }], [[to('A', 'east', 80, '80 km', 'none'), to('A', 'west', 50, '', 'to the west')], { x: -50, y: 0 }], [[to('A', 'east', 90, '', 'east'), to('A', 'west', 40, '', 'west')], { x: 90, y: 0 }], [[to('A', 'unsaid', 90, '90 km', ''), to('A', 'east', 90, '90 km')], { x: 90, y: 0 }], [[to('A', 'south', -40, '40 km'), to('A', 'east', 90, '90 km', 'east')], { x: 90, y: 0 }]] as const) {
      const { world, problems } = read(...where);
      expect([world.places.map(place => place.at), problems]).toEqual([[{ x: 0, y: 0 }, at], []]);
    }
  });

  it('has around the map, not on it, the lakes and the lands that are said to be far off it, where a river goes on past its edge', () => {
    const answer = {
      lands: [{ ...ANSWER.lands[0], where: where('Harrowgate', 'south', 80) }, { ...ANSWER.lands[1], where: where('Harrowgate', 'west', 1) }],
      places: [{ name: 'Harrowgate', kind: 'city' }],
      lakes: [{ name: 'Mirror', where: where('Harrowgate', 'southeast', 15, 'miles'), radius: 482 }, { name: 'Tarn', where: where('Harrowgate', 'north', 2), radius: 1 }],
      rivers: [{ name: 'Harrow', through: ['The Downs', 'Harrowgate'], into: 'Mirror' }],
      outside: [{ name: 'Mirror', direction: 'south' }, { name: 'The Empire', direction: 'east' }],
    };
    const { world, lands, outside, problems } = worldFromAnswer(answer, { ...scope, across: 4, sea: [], places: [scope.places[0]], lakes: ['Mirror', 'Tarn'], rivers: ['Harrow'] })!;
    expect([lands.map(({ name }) => name), world.grounds!.map(({ at }) => at)]).toEqual([['The Teeth'], [{ x: -1, y: 0 }]]);
    expect(world.lakes).toEqual([{ name: 'Tarn', at: { x: 0, y: -3 }, radius: 1 }]);
    expect(world.rivers).toEqual([{ name: 'Harrow', through: [{ x: 0, y: 0 }], into: 'edge' }]);
    expect(outside.map(({ name, direction }) => [name, direction])).toEqual([['The Empire', 'east'], ['The Downs', 'south'], ['Mirror', 'southeast']]);
    expect(problems.map(sentenceOf)).toEqual(['The Downs is about 80 from Harrowgate, to the south: too far away to be on the map.', 'Mirror is about 26 from Harrowgate, to the southeast: too far away to be on the map.']);
  });

  it('has a place off the map that is said to be too far away, with all that is placed by it, and tells of them', () => {
    const { world, places, outside, problems } = worldFromAnswer({
      places: [{ name: 'Harrowgate', kind: 'city' }, { name: 'Saltmouth', kind: 'town', by: 'sea', where: where('Harrowgate', 'west', 900) }, { name: 'High Pass', kind: 'village', where: where('Saltmouth', 'north', 5) }, { name: 'The Mill', kind: 'landmark', where: where('Harrowgate', 'north', 5) }],
      rivers: [{ name: 'Harrow', through: ['Harrowgate', 'Saltmouth'], into: 'sea' }],
    }, { ...scope, lands: [], lakes: [], rivers: ['Harrow'], sea: [], places: [...scope.places, { name: 'The Mill', inside: [] }] })!;
    expect([places.map(({ name }) => name), world.places.map(({ name }) => name)]).toEqual([['Harrowgate', 'The Mill'], ['Harrowgate', 'The Mill']]);
    expect(world.places[1].at).toEqual({ x: 0, y: -5 });
    expect(outside).toEqual([{ name: 'Saltmouth', direction: 'west', at: { x: -900, y: 0 } }, { name: 'High Pass', direction: 'west', at: { x: -900, y: -5 } }]);
    expect(problems.map(({ code, name }) => [code, name])).toEqual([['too-far', 'Saltmouth'], ['too-far', 'High Pass']]);
    expect(world.rivers).toEqual([{ name: 'Harrow', through: [{ x: 0, y: 0 }], into: 'edge' }]);
  });

  it('has the sea on the side of the farthest harbour where there are only harbours', () => {
    const { world } = worldFromAnswer({ places: [{ name: 'A', kind: 'town', by: 'sea' }, { name: 'B', kind: 'town', by: 'sea', where: where('A', 'south', 80) }] }, { ...scope, sea: null, lands: [], lakes: [], rivers: [], places: [{ name: 'A', inside: [] }, { name: 'B', inside: [] }] })!;
    expect(world.sea).toEqual(['east']);
  });

  it('goes as far as it is to at least, along its longer side', () => {
    const [wide, high] = ['east', 'north'].map(direction => worldFromAnswer({ places: [{ name: 'A', kind: 'town' }, { name: 'B', kind: 'town', where: where('A', direction, 20) }] }, scope)!.world);
    expect([wide.width, wide.height, high.width, high.height]).toEqual([300, 180, 180, 300]);
  });

  it('says which rivers it knows nothing of, and lets more places be asked for than a model names', () => {
    const names = Array.from({ length: MOST.places + 6 }, (_, i) => `P${i}`);
    const { world, problems } = worldFromAnswer({ places: names.map(name => ({ name, kind: 'village', where: where('P0', 'here', 0) })), rivers: [{ name: 'Harrow', through: ['Oldtown'], into: 'sea' }] }, { ...scope, places: names.map(name => ({ name, inside: [] })), lands: [], lakes: [] })!;
    expect(world.places).toHaveLength(names.length);
    expect(problems.map(sentenceOf)).toEqual(['Nothing says where Harrow flows, so it is not on the map.', 'Nothing says where Beck flows, so it is not on the map.']);
  });

  it('is a world that a map can be made of whatever the answer is', () => {
    const roll = new Chance(1).rolls();
    let rolls = 0;
    const some = (most: number) => Math.floor(roll(rolls++) * most);
    const one = <T>(list: readonly T[]) => list[some(list.length)];
    const names = ['Harrowgate', 'Saltmouth', 'High Pass', 'The Downs', 'The Teeth', 'Mirror', 'Harrow', 'Nowhere', ''];
    const relations = () => Array.from({ length: some(4) }, () => ({ from: one(names), direction: one(['north', 'southwest', 'here', 'unsaid', 'up']), unit: one(['km', 'm', 'days_on_foot', 'days_by_ship', 'parsecs']), distance: one([0, 0.5, 3, 80, 20000, -4, 1e300, '9', null]) }));
    const things = () => Array.from({ length: some(12) }, () => ({ name: one(names), where: relations(), radius: one([0, 1, 40, 2000, 1e9, 'wide']), kind: one(['walled_city', 'village', 'landmark', 'palace']), by: one(['sea', 'none', 7]), height: one(['flat', 'mountains', 9]), cover: one(['snow', 'forest', 'glass']), through: [one(names), one(names)], into: one(['sea', 'edge', 'Mirror', 'up']) }));
    let made = 0;
    for (let i = 0; i < 60; i++) {
      const read = worldFromAnswer({ lands: things(), places: things(), lakes: things(), rivers: things() }, { ...scope, sea: one([null, [], ['east'] as const]) });
      if (!read) continue;
      const { map } = worldMap({ world: read.world, cellSize: scope.across / 15, seed: i });
      expect(map.cells).toHaveLength(map.cols * map.rows);
      made++;
    }
    expect(made).toBeGreaterThan(40);
  });
});
