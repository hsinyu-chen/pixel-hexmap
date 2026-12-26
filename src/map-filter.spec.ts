import { describe, expect, it } from 'vitest';
import { FILTERS, daylight, shownFilters, type MapFilter } from './map-filter.js';
import { rgbOf } from './tile-pixels.js';

describe('daylight', () => {
  it('is nothing by day, the night from evening to morning, and dawn and dusk in between', () => {
    expect([8, 12, 17].map(daylight)).toEqual([null, null, null]);
    expect([20, 23.99, 0, 3, 5].map(daylight)).toEqual(Array(5).fill(FILTERS.night));
    expect(daylight(6.5)).toEqual(FILTERS.dawn);
    expect(daylight(18.5)).toEqual(FILTERS.dusk);
  });

  it('starts over past either end of a day', () => {
    for (const hour of [0, 5.5, 7, 12, 18, 19.25, 23]) {
      expect(daylight(hour + 24)).toEqual(daylight(hour));
      expect(daylight(hour - 48)).toEqual(daylight(hour));
    }
  });

  it('changes what a white and a black map look like without a jump, in filters that are all right', () => {
    const over = (value: number, filter: MapFilter | null) => (filter ? rgbOf(filter.color).map(part => value + (part - value) * filter.opacity) : [value, value, value]);
    const step = 1 / 60;
    for (let hour = 0; hour < 24; hour += step) {
      const [now, next] = [daylight(hour), daylight(hour + step)];
      expect(shownFilters([now])).toHaveLength(now ? 1 : 0);
      for (const value of [0, 255]) {
        const change = over(value, now).map((part, k) => Math.abs(part - over(value, next)[k]));
        expect(Math.max(...change), `at ${hour}`).toBeLessThan(3);
      }
      expect(Math.abs((now?.lights ?? 0) - (next?.lights ?? 0))).toBeLessThan(0.03);
    }
  });

  it.each([NaN, Infinity, -Infinity])('takes no %s for an hour', hour => {
    expect(() => daylight(hour)).toThrow(`The hour is ${hour}`);
  });
});

describe('shownFilters', () => {
  it('passes over what shows nothing, and keeps the order of the others', () => {
    const [night, some] = [FILTERS.night, { ...FILTERS.remembered, cells: [1, 1, 0] }];
    expect(shownFilters([null, some, { ...some, cells: [] }, night, null], 2)).toEqual([some, night]);
  });

  it.each<[string, object, string]>([
    ['a colour by its name', { color: 'red' }, '`color` of filter 1 is red; it takes a colour written "#rrggbb".'],
    ['no colour', { color: undefined }, '`color` of filter 1 is undefined'],
    ['an opacity past all', { opacity: 1.2 }, '`opacity` of filter 1 is 1.2; it takes a number from 0 to 1.'],
    ['an opacity that is no number', { opacity: NaN }, '`opacity` of filter 1 is NaN'],
    ['lights below none', { lights: -0.1 }, '`lights` of filter 1 is -0.1; it takes a number from 0 to 1.'],
    ['lights over some cells', { lights: 0.5, cells: [1] }, 'Filter 1 has both `lights` and `cells`'],
    ['a cell off the map', { cells: [0, 6] }, '`cells` of filter 1 has the cell 6; the cells of the map go from 0 to 5.'],
    ['a cell that is no number', { cells: [0.5] }, '`cells` of filter 1 has 0.5; it takes the numbers of cells.'],
    ['a cell before the first', { cells: [-1] }, '`cells` of filter 1 has -1; it takes the numbers of cells.'],
  ])('says what is wrong with %s', (_what, change, message) => {
    expect(() => shownFilters([null, { color: '#102030', opacity: 0.5, ...change }], 6)).toThrow(message);
  });
});
