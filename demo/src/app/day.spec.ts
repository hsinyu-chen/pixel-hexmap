import { TestBed } from '@angular/core/testing';
import { FILTERS, daylight, type MapFilter } from 'pixel-hexmap';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Day, MAP_TIMES } from './day';

describe('Day', () => {
  let day: Day;

  beforeEach(() => {
    vi.useFakeTimers();
    day = TestBed.inject(Day);
    TestBed.tick();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('goes through a day in a minute, from a morning on, with as long for each time of day', () => {
    const seen = Array.from({ length: 60 }, () => {
      const filter = day.filter();
      vi.advanceTimersByTime(1000);
      return filter;
    });
    const lights: readonly (MapFilter | null)[] = [null, FILTERS.dusk, FILTERS.night, FILTERS.dawn];
    const names = seen.map(filter => 'dkna'[lights.findIndex(light => JSON.stringify(light) === JSON.stringify(filter))] ?? '.').join('');
    // Each stays for nine seconds, the last of which begins its turn into the next.
    expect(names).toBe(['dddddddddd.....', 'kkkkkkkkkk.....', 'nnnnnnnnnn.....', 'aaaaaaaaaa.....'].join(''));
    expect(day.hour()).toBeCloseTo(8);
  });

  it('gives the same filter for as long as the light is the same', () => {
    vi.advanceTimersByTime(32_000);
    const night = day.filter();
    vi.advanceTimersByTime(1000);
    expect(day.filter()).toBe(night);
  });

  it('stands still while nobody sees the page', () => {
    vi.advanceTimersByTime(32_000);
    const hour = day.hour();
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    vi.advanceTimersByTime(5000);
    expect(day.hour()).toBe(hour);
  });

  it('stays at the time that is chosen, and passes on from there', () => {
    const lights = MAP_TIMES.slice(1).map(time => {
      day.choose(time);
      TestBed.tick();
      vi.advanceTimersByTime(20_000);
      return day.filter();
    });
    expect(lights).toEqual([FILTERS.dawn, null, FILTERS.dusk, FILTERS.night]);
    day.choose('dusk');
    day.choose('passing');
    TestBed.tick();
    expect(day.filter()).toEqual(FILTERS.dusk);
    vi.advanceTimersByTime(16_000);
    expect(day.filter()).toEqual(FILTERS.night);
  });

  it('is by day, and stays so, where the system asks for less motion', () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
    TestBed.resetTestingModule();
    const still = TestBed.inject(Day);
    TestBed.tick();
    vi.advanceTimersByTime(20_000);
    expect([still.time(), still.filter()]).toEqual(['day', daylight(12)]);
  });
});
