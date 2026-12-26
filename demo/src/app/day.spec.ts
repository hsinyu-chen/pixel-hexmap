import { TestBed } from '@angular/core/testing';
import { FILTERS } from 'pixel-hexmap';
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

  it('goes through a day in a minute, from an afternoon through the night', () => {
    const first = day.hour();
    expect(day.filter()).toBeNull();
    vi.advanceTimersByTime(20_000);
    expect(day.filter()).toEqual(FILTERS.night);
    vi.advanceTimersByTime(40_000);
    expect(day.hour()).toBeCloseTo(first);
  });

  it('gives the same filter for as long as the light is the same', () => {
    vi.advanceTimersByTime(20_000);
    const night = day.filter();
    vi.advanceTimersByTime(1000);
    expect(day.filter()).toBe(night);
  });

  it('stands still while it is off or nobody sees the page, and lies over nothing while it is off', () => {
    vi.advanceTimersByTime(20_000);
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
