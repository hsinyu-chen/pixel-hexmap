import { Component } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { STYLE_IDS } from 'pixel-hexmap';
import { FloorLights } from 'pixel-hexmap/rooms';
import { mockCanvases } from 'pixel-hexmap/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { firePointer } from '../../../../src/testing/fake-gestures';
import { Hdr } from '../hdr';
import { HouseMaker } from './house-maker';
import { HouseStage } from './house-stage';
import { Houses } from './houses';
import { READY_HOUSES, READY_HOUSE_IDS, hasRoom, type ReadyHouse } from './ready-houses';

@Component({ selector: 'app-house-page', imports: [HouseMaker, HouseStage], template: '<app-house-stage /><app-house-maker />' })
class HousePage {}

describe('the houses', () => {
  let fixture: ComponentFixture<HousePage>;
  let host: HTMLElement;
  let houses: Houses;

  beforeEach(async () => {
    mockCanvases();
    fixture = TestBed.createComponent(HousePage);
    host = fixture.nativeElement as HTMLElement;
    document.body.append(host);
    houses = TestBed.inject(Houses);
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture.destroy();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  const all = <T extends HTMLElement>(selector: string, text = '') => [...host.querySelectorAll<T>(selector)].filter(({ textContent }) => textContent.trim().startsWith(text));
  const room = (name: string) => all<HTMLButtonElement>('.room').find(({ textContent }) => textContent.trim() === name)!;
  const roomNames = () => all('.room').map(({ textContent }) => textContent.trim());
  const placeOf = (id: string) => {
    const { x, y } = houses.rooms().find(one => one.id === id)!;
    return { x, y };
  };
  async function click(selector: string, text = ''): Promise<void> {
    all(selector, text)[0].click();
    await fixture.whenStable();
  }
  const picture = () => host.querySelector('canvas')!;

  it('opens each house that there is in a style, and goes from floor to floor', async () => {
    for (const style of ['gothic', 'ironfaith', 'wasteland', 'space'] as const) {
      houses.setStyle(style);
      await fixture.whenStable();
      expect(all('.ready button').length).toBeGreaterThan(2);
      for (const i of houses.ready().keys()) {
        all('.ready button')[i].click();
        await fixture.whenStable();
        const { floors } = houses.plan();
        expect(houses.plan().style).toBe(style);
        expect(all('.ready [aria-pressed=true]')).toEqual([all('.ready button')[i]]);
        expect(all('.floors button')).toHaveLength(floors.length);
        for (const floor of floors) {
          houses.goTo(floor.floor);
          await fixture.whenStable();
          expect(roomNames(), `${houses.house()} ${floor.floor}`).toHaveLength(floor.rooms.filter(one => one.id !== null).length);
          expect(picture().width).toBeGreaterThan(100);
        }
      }
    }
    expect(all('.floors [aria-pressed=true]')).toHaveLength(1);
  });

  it('has houses in every style, and only rooms in them that the style has', () => {
    for (const style of STYLE_IDS) {
      const ready = READY_HOUSE_IDS.filter(id => (READY_HOUSES[id] as ReadyHouse).styles.includes(style));
      expect(ready.length, style).toBeGreaterThan(2);
      for (const id of ready) {
        const { floors, cellars = [] }: ReadyHouse = READY_HOUSES[id];
        expect([...floors, ...cellars].flat().filter(kind => !hasRoom(style, kind)), `${style} ${id}`).toEqual([]);
      }
    }
  });

  const kinds = () => all('[aria-labelledby=add-room] select:first-of-type option').map(({ textContent }) => textContent);

  it('names rooms after the time of the style', async () => {
    houses.open('smithy', 'medieval');
    await fixture.whenStable();
    expect(roomNames()).toContain('Cart shed');
    expect(kinds()).not.toContain('Garage');
    houses.open('garage', 'modern');
    await fixture.whenStable();
    expect(roomNames()).toContain('Garage');
  });

  it('opens another house in a style that has no such one', async () => {
    expect(kinds()).not.toContain('Airlock');
    houses.add('study', 0);
    houses.setStyle('western');
    expect([houses.house(), houses.rooms().some(({ kind }) => kind === 'study')]).toEqual(['inn', true]);
    houses.setStyle('space');
    await fixture.whenStable();
    expect([houses.house(), houses.plan().style, houses.chosen()]).toEqual(['station', 'space', null]);
    expect(kinds()).toContain('Airlock');
  });

  it('picks a room, and says of it who is there, whether it shows and whether it has jokes', async () => {
    room('Kitchen').click();
    await fixture.whenStable();
    expect(houses.chosen()).toBe('kitchen 1');
    expect(host.querySelector('#chosen-room')!.textContent).toBe('Kitchen');
    expect(room('Kitchen').getAttribute('aria-pressed')).toBe('true');
    const [here, hidden, jokes] = all<HTMLInputElement>('[aria-labelledby=chosen-room] input');
    expect([here.checked, hidden.checked, jokes.checked]).toEqual([false, false, true]);
    for (const box of [here, hidden, jokes]) box.click();
    await fixture.whenStable();
    expect([houses.here(), houses.hidden(), houses.noJokes()]).toEqual(['kitchen 1', ['kitchen 1'], ['kitchen 1']]);
    const pressed = host.querySelector('.room[aria-pressed=true]')!;
    expect([pressed.textContent.trim(), pressed.getAttribute('aria-label')]).toEqual(['', 'Kitchen']);
    for (const box of [here, hidden, jokes]) box.click();
    await fixture.whenStable();
    expect([houses.here(), houses.hidden(), houses.noJokes()]).toEqual([null, [], []]);
  });

  it('adds a room without moving the others, and takes it away again, but never the last one', async () => {
    const before = houses.rooms().filter(({ id }) => id !== null);
    const [, kind, floor] = all<HTMLSelectElement>('select');
    kind.value = 'kitchen';
    floor.value = '0';
    await click('[aria-labelledby=add-room] button');
    expect(houses.chosen()).toBe('kitchen 2');
    expect(roomNames()).toContain('Kitchen 2');
    for (const { id, x, y } of before) expect(placeOf(id!)).toEqual({ x, y });
    await click('.remove');
    expect(houses.chosen()).toBeNull();
    expect(roomNames()).not.toContain('Kitchen 2');
    while (houses.canRemove()) houses.remove(houses.plan().floors.flatMap(({ rooms }) => rooms).find(({ id }) => id !== null)!.id!);
    houses.chosen.set(houses.rooms().find(({ id }) => id !== null)!.id);
    await fixture.whenStable();
    expect(host.querySelector<HTMLButtonElement>('.remove')!.disabled).toBe(true);
  });

  it('builds the house in another style and lays it out another way, with the same rooms', async () => {
    const before = [...roomNames()].sort();
    const [style] = all<HTMLSelectElement>('select');
    style.value = 'gothic';
    style.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(houses.plan().style).toBe('gothic');
    await click('button', 'Another layout');
    expect(Number(houses.plan().seed)).toBe(2);
    expect([...roomNames()].sort()).toEqual(before);
  });

  it('moves a room by a metre with an arrow key', async () => {
    const before = placeOf('kitchen 1');
    room('Kitchen').dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    expect(placeOf('kitchen 1')).toEqual(before);
    const moved = vi.spyOn(houses, 'move');
    const event = new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true });
    room('Kitchen').dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(moved).toHaveBeenCalledWith('kitchen 1', { x: before.x + 16, y: before.y });
  });

  it('drags a room, which picks it, but not with a shaky click or a finger that scrolls', async () => {
    const before = placeOf('kitchen 1');
    const drag = (by: number, kind: 'mouse' | 'touch' = 'mouse') => {
      const button = room('Kitchen');
      firePointer(button, 'pointerdown', { id: 1, x: 50, y: 50, type: kind });
      firePointer(button, 'pointermove', { id: 1, x: 50 + by, y: 50, type: kind });
      firePointer(button, 'pointerup', { id: 1, x: 50 + by, y: 50, type: kind });
    };
    drag(3);
    drag(200, 'touch');
    expect([placeOf('kitchen 1'), houses.chosen()]).toEqual([before, null]);
    drag(200);
    await fixture.whenStable();
    expect(placeOf('kitchen 1').x).toBeGreaterThan(before.x);
    expect(houses.chosen()).toBe('kitchen 1');
  });

  it('makes a file of the floor, three times as large', async () => {
    const stage = fixture.debugElement.children[0].componentInstance as HouseStage;
    let size: readonly number[] = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: (_: unknown, _x: number, _y: number, width: number, height: number) => { size = [width, height]; } } as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(done => done(new Blob(['png'])));
    expect(await stage.png()).toBeInstanceOf(Blob);
    expect(size).toEqual([picture().width * 3, picture().height * 3]);
  });

  it('has lights brighter than white for as long as they are asked for', async () => {
    const lit = vi.spyOn(FloorLights.prototype, 'setHdrLights').mockResolvedValue(true);
    const [shown, hdr] = [vi.spyOn(FloorLights.prototype, 'show'), TestBed.inject(Hdr)];
    (hdr as unknown as { isHdrScreen: { set(is: boolean): void } }).isHdrScreen.set(true);
    await fixture.whenStable();
    const glow = host.querySelector<HTMLCanvasElement>('.glow')!;
    expect(glow.previousElementSibling).toBe(picture());
    expect(lit).toHaveBeenLastCalledWith(glow);
    houses.goTo(1);
    await fixture.whenStable();
    expect(shown).toHaveBeenCalledOnce();
    hdr.turn(false);
    await fixture.whenStable();
    expect(host.querySelector('.glow')).toBeNull();
    expect(lit).toHaveBeenLastCalledWith(null);
  });
});
