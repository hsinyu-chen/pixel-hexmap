import { TestBed } from '@angular/core/testing';
import { FILTERS, type MapFilter } from 'pixel-hexmap';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Day } from './day';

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

  it('stands still while it is off or nobody sees the page, and lies over nothing while it is off', () => {
    vi.advanceTimersByTime(32_000);
    const hour = day.hour();
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    vi.advanceTimersByTime(5000);
    expect(day.hour()).toBe(hour);
    hidden.mockRestore();
    day.passes.set(false);
    TestBed.tick();
    vi.advanceTimersByTime(5000);
    expect([day.hour(), day.filter()]).toEqual([hour, null]);
    day.passes.set(true);
    TestBed.tick();
    vi.advanceTimersByTime(1000);
    expect(day.hour()).toBeGreaterThan(hour);
  });
});
