import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Hdr } from './hdr';

describe('Hdr', () => {
  let screen: EventTarget & { matches: boolean };

  beforeEach(() => {
    screen = Object.assign(new EventTarget(), { matches: true });
    vi.spyOn(window, 'matchMedia').mockReturnValue(screen as unknown as MediaQueryList);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  const visit = () => {
    TestBed.resetTestingModule();
    return TestBed.inject(Hdr);
  };
  const turnScreen = (matches: boolean) => {
    screen.matches = matches;
    screen.dispatchEvent(Object.assign(new Event('change'), { matches }));
  };

  it('is on until it is turned off, which stays for the next visit', () => {
    const one = visit();
    expect([one.isOn(), one.isAsked()]).toEqual([true, true]);
    one.turn(false);
    expect([one.isOn(), one.isAsked()]).toEqual([false, false]);
    const next = visit();
    expect([next.isOn(), next.isOffered()]).toEqual([false, true]);
    next.turn(true);
    expect(next.isOffered()).toBe(true);
    expect(visit().isOn()).toBe(true);
  });

  it('is offered on a screen with HDR alone, as that changes', () => {
    screen.matches = false;
    const one = visit();
    one.works.set(true);
    expect([one.isOffered(), one.isAsked()]).toEqual([false, false]);
    turnScreen(true);
    expect([one.isOffered(), one.isAsked()]).toEqual([true, true]);
    turnScreen(false);
    expect([one.isOffered(), one.isAsked()]).toEqual([false, false]);
  });

  it('is offered once the map has it, and never in a browser that cannot show it', () => {
    const one = visit();
    expect(one.isOffered()).toBe(false);
    one.works.set(true);
    expect(one.isOffered()).toBe(true);
    one.works.set(false);
    expect([one.isOffered(), one.isAsked()]).toEqual([false, false]);
  });

  it('works where the browser keeps nothing', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('denied');
    });
    const one = visit();
    expect(one.isOn()).toBe(true);
    one.turn(false);
    expect(one.isOn()).toBe(false);
  });
});
