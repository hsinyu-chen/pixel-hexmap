// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MapGestures } from './gestures.js';
import { fakeFrames, firePointer, fireWheel, type PointerAt } from './testing/fake-gestures.js';

describe('MapGestures', () => {
  const view = document.defaultView!;
  const [ownFrame, ownCancel] = [view.requestAnimationFrame, view.cancelAnimationFrame];
  let frame: () => void;
  let now: number;
  let still: boolean;
  const made: MapGestures[] = [];

  beforeEach(() => {
    now = 1000;
    still = false;
    frame = fakeFrames(view, () => now);
    vi.spyOn(view.performance, 'now').mockImplementation(() => now);
    vi.spyOn(view, 'matchMedia').mockImplementation(() => ({ matches: still }) as MediaQueryList);
  });

  afterEach(async () => {
    for (const gestures of made.splice(0)) gestures.dispose();
    await laterTask();
    vi.restoreAllMocks();
    [view.requestAnimationFrame, view.cancelAnimationFrame] = [ownFrame, ownCancel];
    document.body.replaceChildren();
  });

  /** Gestures on a box with a button in it, which what is fired presses unless told otherwise. */
  function setup({ press = 'drag', touchScrolls, owner = document }: { press?: MapGestures['press']; touchScrolls?: boolean; owner?: Document } = {}) {
    const box = owner.createElement('div');
    const button = owner.createElement('button');
    box.append(button);
    owner.body.append(box);
    const state = { clicks: 0, /** The map is not at its edge. */ moves: true };
    button.addEventListener('click', () => state.clicks++);
    const told: string[] = [];
    const capture = vi.spyOn(box, 'setPointerCapture').mockImplementation(() => undefined);
    const gestures = new MapGestures(box, {
      touchScrolls,
      onZoom: (steps, { x, y }) => told.push(`zoom ${steps} at ${x},${y}`),
      onDrag: ({ x, y }) => {
        told.push(`drag ${Math.round(x)},${Math.round(y)}`);
        return state.moves;
      },
      onPinch: (times, from, to) => told.push(`pinch ${times.toFixed(2)} ${from.x},${from.y} > ${to.x},${to.y}`),
      onPinchEnd: ({ x, y }) => told.push(`pinched ${x},${y}`),
      onStroke: points => told.push(`stroke ${points.map(({ x, y }) => `${x},${y}`).join(' ')}`),
      onStrokeEnd: kept => told.push(kept ? 'stroke kept' : 'stroke taken back'),
    });
    gestures.press = press;
    made.push(gestures);
    return {
      box, button, capture, gestures, state,
      /** What was told since it was last asked, without a frame. */
      toldNow: () => told.splice(0),
      /** The same, the next frame included. */
      told: () => {
        frame();
        return told.splice(0);
      },
      fire: (type: string, at: PointerAt) => firePointer(button, type, at),
      wheel: (init: WheelEventInit) => fireWheel(button, { clientX: 5, clientY: 6, ...init }),
      click: (detail: number) => button.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail })),
    };
  }

  /** Resolves once the timers due by now have run. */
  const laterTask = () => new Promise(resolve => setTimeout(resolve, 2));
  const mouse = { type: 'mouse' } as const;
  const prevented = (target: EventTarget, type: string, button: number) => !target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button }));

  describe('the wheel', () => {
    it('zooms a step a notch, about the cursor, in when turned away, and keeps the page from scrolling or zooming', () => {
      const s = setup();
      expect(s.wheel({ deltaY: -100 }).defaultPrevented).toBe(true);
      expect(s.toldNow()).toEqual([]);
      expect(s.told()).toEqual(['zoom 1 at 5,6']);
      s.wheel({ deltaY: 900 });
      expect(s.told()).toEqual(['zoom -1 at 5,6']);
    });

    it('adds up small turns to a step, and starts over once turned back', () => {
      const s = setup();
      const turn = (times: number, deltaY: number) => {
        for (let i = 0; i < times; i++) s.wheel({ deltaY });
        return s.told();
      };
      expect(turn(4, -10)).toEqual([]);
      expect(turn(1, -10)).toEqual(['zoom 1 at 5,6']);
      expect(turn(4, -10)).toEqual([]);
      expect(turn(4, 10)).toEqual([]);
      expect(turn(1, 10)).toEqual(['zoom -1 at 5,6']);
    });

    it('counts lines and pages in pixels', () => {
      const s = setup();
      s.wheel({ deltaY: 1, deltaMode: 1 });
      expect(s.told()).toEqual([]);
      s.wheel({ deltaY: 1, deltaMode: 1 });
      expect(s.told()).toHaveLength(1);
      s.wheel({ deltaY: 1, deltaMode: 2 });
      expect(s.told()).toHaveLength(1);
    });

    it('adds up a pinch on a touchpad by itself', () => {
      const s = setup();
      s.wheel({ deltaY: -30 });
      expect(s.wheel({ deltaY: -30, ctrlKey: true }).defaultPrevented).toBe(true);
      expect(s.told()).toEqual([]);
      s.wheel({ deltaY: -10, ctrlKey: true });
      expect(s.told()).toEqual(['zoom 1 at 5,6']);
    });

    it('tells the steps of one frame together', () => {
      const s = setup();
      for (let i = 0; i < 2; i++) s.wheel({ deltaY: -100 });
      expect(s.told()).toEqual(['zoom 2 at 5,6']);
      s.wheel({ deltaY: -100 });
      s.wheel({ deltaY: 100 });
      expect(s.told()).toEqual([]);
    });

    it('stays with the browser sideways and with Shift', () => {
      const s = setup();
      for (const init of [{ deltaX: 100, deltaY: 20 }, { deltaY: 100, shiftKey: true }]) expect(s.wheel(init).defaultPrevented).toBe(false);
      expect(s.told()).toEqual([]);
    });
  });

  describe('a drag', () => {
    it('starts past 5 pixels, only then captures the pointer, and tells each frame how far it went', () => {
      const s = setup();
      s.fire('pointerdown', { x: 100, y: 100, ...mouse });
      s.fire('pointermove', { x: 103, y: 104, ...mouse });
      expect(s.capture).not.toHaveBeenCalled();
      expect(s.told()).toEqual([]);

      s.fire('pointermove', { x: 106, y: 100, ...mouse });
      expect(s.capture).toHaveBeenCalledExactlyOnceWith(1);
      s.fire('pointermove', { x: 110, y: 90, ...mouse });
      expect(s.told()).toEqual(['drag 10,-10']);
      s.fire('pointermove', { x: 111, y: 90, ...mouse });
      s.fire('pointerup', { x: 111, y: 90, buttons: 0, ...mouse });
      expect(s.toldNow()).toEqual(['drag 1,0']);
      s.fire('pointermove', { x: 150, y: 90, ...mouse });
      expect(s.told()).toEqual([]);
    });

    it('clicks nothing, whether or not the browser reports a click, but leaves the keyboard and the next press alone', () => {
      const s = setup();
      const press = (to: number) => {
        s.fire('pointerdown', { x: 0, y: 0, ...mouse });
        s.fire('pointermove', { x: to, y: 0, ...mouse });
        s.fire('pointerup', { x: to, y: 0, buttons: 0, ...mouse });
      };
      press(5);
      expect(s.click(1)).toBe(true);
      expect(s.state.clicks).toBe(1);

      press(20);
      expect(s.click(1)).toBe(false);
      expect(s.state.clicks).toBe(1);
      expect(s.click(0)).toBe(true);
      expect(s.state.clicks).toBe(2);

      press(0);
      s.click(1);
      expect(s.state.clicks).toBe(3);
    });

    it('is not started by another button', () => {
      const s = setup();
      for (const button of [1, 2]) s.fire('pointerdown', { x: 0, y: 0, button, ...mouse });
      s.fire('pointermove', { x: 50, y: 0, ...mouse });
      expect(s.told()).toEqual([]);
    });

    it.each(['pointercancel', 'lostpointercapture'])('ends with %s', type => {
      const s = setup();
      s.fire('pointerdown', { x: 0, y: 0 });
      s.fire('pointermove', { x: 10, y: 0 });
      // The button loses the finger as the box captures it.
      s.fire('lostpointercapture', { x: 10, y: 0 });
      s.fire('pointermove', { x: 20, y: 0 });
      expect(s.told()).toEqual(['drag 20,0']);
      firePointer(s.box, type, { x: 0, y: 0 });
      s.fire('pointermove', { x: 60, y: 0 });
      expect(s.told()).toEqual([]);
    });

    it.each(['mouse', 'pen'] as const)('ends once the %s comes back no longer pressed', type => {
      const s = setup();
      s.fire('pointerdown', { x: 0, y: 0, type });
      s.fire('pointermove', { x: 50, y: 0, type, buttons: 0 });
      s.fire('pointermove', { x: 90, y: 0, type, buttons: 0 });
      expect(s.told()).toEqual([]);
    });

    it('does not become a pinch by a press left over', () => {
      const s = setup();
      s.fire('pointerdown', { x: 0, y: 0 });
      s.fire('pointerdown', { id: 7, x: 0, y: 0, primary: true });
      s.fire('pointermove', { id: 7, x: 30, y: 0 });
      expect(s.told()).toEqual(['drag 30,0']);
    });
  });

  describe('a press on the element itself', () => {
    /** Whether a press at `x`, `y` of a box 200 × 100 pixels large drags, with `bar` pixels of it for each scroll bar beside `content` × `content` pixels. */
    function drags(x: number, y: number, { bar = 0, content = 0, overflow = 'auto' } = {}): boolean {
      const s = setup();
      // happy-dom does not take the shorthand apart.
      [s.box.style.overflowX, s.box.style.overflowY] = [overflow, overflow];
      const size = { offsetWidth: 200, offsetHeight: 100, clientWidth: 200 - bar, clientHeight: 100 - bar };
      Object.defineProperties(s.box, Object.fromEntries(Object.entries({ ...size, scrollWidth: Math.max(content, size.clientWidth), scrollHeight: Math.max(content, size.clientHeight) }).map(([key, value]) => [key, { value }])));
      firePointer(s.box, 'pointerdown', { x, y, ...mouse });
      firePointer(s.box, 'pointermove', { x: x - 30, y, ...mouse });
      return s.told().length > 0;
    }

    it('drags a map that is the element, up to its edges', () => {
      expect([drags(100, 50), drags(199, 99), drags(0, 0)]).toEqual([true, true, true]);
    });

    it('drags by the ground beside the map, but not by the scroll bars, beside the content or over it', () => {
      const beside = { bar: 17, content: 500 };
      expect([drags(100, 50, beside), drags(190, 50, beside), drags(100, 90, beside)]).toEqual([true, false, false]);
      const over = { content: 500 };
      expect([drags(100, 50, over), drags(190, 50, over), drags(100, 90, over)]).toEqual([true, false, false]);
      // Right beside a bar with room of its own.
      expect([drags(180, 50, beside), drags(100, 80, beside)]).toEqual([true, true]);
    });

    it.each(['hidden', 'clip', 'visible'])('drags up to the edges of a box with more in it and overflow %s, which has no scroll bars', overflow => {
      const more = { content: 500, overflow };
      expect([drags(199, 50, more), drags(100, 99, more)]).toEqual([true, true]);
    });

    it('clicks nothing on it after a drag either', () => {
      const s = setup();
      const clicked = vi.fn();
      s.box.addEventListener('click', clicked);
      firePointer(s.box, 'pointerdown', { x: 0, y: 0, ...mouse });
      firePointer(s.box, 'pointermove', { x: 30, y: 0, ...mouse });
      firePointer(s.box, 'pointerup', { x: 30, y: 0, buttons: 0, ...mouse });
      s.box.dispatchEvent(new MouseEvent('click', { detail: 1 }));
      expect(clicked).not.toHaveBeenCalled();
    });

    it('clicks a button after a drag whose press the page keeps from the gestures', () => {
      const s = setup();
      s.button.addEventListener('pointerdown', event => event.stopPropagation());
      firePointer(s.box, 'pointerdown', { x: 0, y: 0, ...mouse });
      firePointer(s.box, 'pointermove', { x: 30, y: 0, ...mouse });
      firePointer(s.box, 'pointerup', { x: 30, y: 0, buttons: 0, ...mouse });
      firePointer(s.button, 'pointerdown', { x: 30, y: 0, ...mouse });
      s.click(1);
      expect(s.state.clicks).toBe(1);
    });
  });

  describe('a finger let go in motion', () => {
    /** Drags 2 pixels a ms to the right for 50 ms, holds still for `rest` ms, then lets go. */
    function flick(rest = 0, type: PointerAt['type'] = 'touch') {
      const s = setup();
      s.fire('pointerdown', { x: 0, y: 0, type, time: now });
      for (let t = 10; t <= 50; t += 10) s.fire('pointermove', { x: 2 * t, y: 0, type, time: now + t });
      now += 50 + rest;
      s.fire('pointerup', { x: 100, y: 0, type, buttons: 0, time: now });
      expect(s.toldNow()).toEqual(['drag 100,0']);
      const drags = () => {
        now += 16;
        return s.told().map(entry => parseInt(entry.slice(5)));
      };
      const tap = () => {
        s.fire('pointerdown', { x: 0, y: 0 });
        s.fire('pointerup', { x: 0, y: 0, buttons: 0 });
        s.click(1);
        return s.state.clicks;
      };
      return { ...s, drags, tap };
    }

    it('goes on ever slower until it stands', () => {
      const s = flick();
      const drags: number[] = [];
      for (let i = 0; i < 200; i++) drags.push(...s.drags());
      expect(drags[0]).toBeGreaterThan(25);
      expect(drags[0]).toBeLessThanOrEqual(32);
      expect(drags.every((drag, i) => i === 0 || drag <= drags[i - 1])).toBe(true);
      expect(drags.length).toBeLessThan(150);
      expect(drags.reduce((sum, drag) => sum + drag, 0)).toBeGreaterThan(550);
    });

    it.each<[string, () => ReturnType<typeof flick>]>([
      ['it stood still before', () => flick(150)],
      ['it is a mouse', () => flick(0, 'mouse')],
      ['the system asks for less motion', () => {
        still = true;
        return flick();
      }],
    ])('stands at once when %s', (_case, flicked) => {
      expect(flicked().drags()).toEqual([]);
    });

    it('is stopped by a tap, which clicks nothing, and the next tap clicks again', () => {
      const s = flick();
      s.drags();
      expect(s.tap()).toBe(0);
      expect(s.tap()).toBe(1);
    });

    it('is over at the edge of the map, so that the next tap clicks', () => {
      const s = flick();
      expect(s.told()).toEqual([]);
      s.state.moves = false;
      expect(s.drags()).toHaveLength(1);
      expect(s.drags()).toEqual([]);
      expect(s.tap()).toBe(1);
    });

    it.each<[string, (s: ReturnType<typeof flick>) => void]>([
      ['at the next press', s => s.fire('pointerdown', { x: 0, y: 0 })],
      ['as the wheel turns', s => s.wheel({ deltaY: 1 })],
      ['when stopped', s => s.gestures.stop()],
      ['with the gestures taken off', s => s.gestures.dispose()],
    ])('stands %s', (_case, end) => {
      const s = flick();
      expect(s.drags()).toHaveLength(1);
      end(s);
      expect(s.drags()).toEqual([]);
    });
  });

  describe('a pinch', () => {
    it('tells its scale and the point between the fingers, then where it ended, and goes on as a drag', () => {
      const s = setup();
      s.fire('pointerdown', { x: 100, y: 100 });
      s.fire('pointerdown', { id: 2, x: 200, y: 100 });
      expect(s.capture.mock.calls).toEqual([[1], [2]]);
      s.fire('pointermove', { x: 60, y: 120 });
      s.fire('pointermove', { id: 2, x: 260, y: 120 });
      expect(s.told()).toEqual(['pinch 2.00 150,100 > 160,120']);

      s.fire('pointerup', { x: 60, y: 120 });
      expect(s.told()).toEqual(['pinched 160,120']);
      s.fire('pointermove', { id: 2, x: 265, y: 120 });
      expect(s.told()).toEqual(['drag 5,0']);
      s.fire('pointerup', { id: 2, x: 265, y: 120 });
      s.click(1);
      expect(s.state.clicks).toBe(0);
    });

    it.each([[60, 0], [250, 1]])('glides on from the finger left %i ms later: %i', (later, frames) => {
      const s = setup();
      s.fire('pointerdown', { x: 0, y: 0, time: now });
      s.fire('pointerdown', { id: 2, x: 100, y: 0, time: now });
      s.fire('pointerup', { x: 0, y: 0, buttons: 0, time: now });
      for (let t = 10; t <= later; t += 10) s.fire('pointermove', { id: 2, x: 100 + 2 * t, y: 0, time: now + t });
      now += later;
      s.fire('pointerup', { id: 2, x: 100 + 2 * later, y: 0, buttons: 0, time: now });
      s.toldNow();
      now += 16;
      expect(s.told()).toHaveLength(frames);
    });

    it('takes over a drag under way, and leaves a third finger out', () => {
      const s = setup();
      s.fire('pointerdown', { x: 0, y: 0 });
      s.fire('pointermove', { x: 40, y: 0 });
      s.fire('pointerdown', { id: 2, x: 140, y: 0 });
      expect(s.toldNow()).toEqual(['drag 40,0']);
      s.fire('pointerdown', { id: 3, x: 500, y: 0 });
      s.fire('pointermove', { id: 3, x: 600, y: 0 });
      s.fire('pointermove', { id: 2, x: 90, y: 0 });
      expect(s.told()).toEqual(['pinch 0.50 90,0 > 65,0']);
    });

    it('is over when the browser takes the fingers away, which is told only if the pinch was', () => {
      const s = setup();
      const pinch = (to: number) => {
        s.fire('pointerdown', { x: 0, y: 0 });
        s.fire('pointerdown', { id: 2, x: 100, y: 0 });
        if (to !== 100) s.fire('pointermove', { id: 2, x: to, y: 0 });
        for (const id of [1, 2]) s.fire('pointercancel', { id, x: 0, y: 0 });
        s.fire('pointermove', { id: 2, x: 50, y: 0 });
        return s.told();
      };
      expect(pinch(200)).toEqual(['pinch 2.00 50,0 > 100,0', 'pinched 100,0']);
      expect(pinch(100)).toEqual([]);
    });
  });

  describe('strokes', () => {
    const strokes = () => setup({ press: 'stroke' });

    it('go from the press on, once a frame along all points since the last, and click nothing', () => {
      const s = strokes();
      s.fire('pointerdown', { x: 10, y: 10, ...mouse });
      expect(s.capture).toHaveBeenCalledExactlyOnceWith(1);
      expect(s.told()).toEqual(['stroke 10,10']);
      s.fire('pointermove', { x: 12, y: 10, ...mouse });
      s.fire('pointermove', { x: 30, y: 15, ...mouse });
      expect(s.toldNow()).toEqual([]);
      expect(s.told()).toEqual(['stroke 10,10 12,10 30,15']);
      s.fire('pointermove', { x: 40, y: 15, ...mouse });
      s.fire('pointerup', { x: 40, y: 15, buttons: 0, ...mouse });
      expect(s.toldNow()).toEqual(['stroke 30,15 40,15', 'stroke kept']);
      s.click(1);
      expect(s.state.clicks).toBe(0);
      s.click(0);
      expect(s.state.clicks).toBe(1);
    });

    it('are told of a press let go of within its frame', () => {
      const s = strokes();
      s.fire('pointerdown', { x: 10, y: 10 });
      s.fire('pointerup', { x: 10, y: 10, buttons: 0 });
      expect(s.told()).toEqual(['stroke 10,10', 'stroke kept']);
    });

    it.each([1, 2])('leave button %i to drag', button => {
      const s = strokes();
      s.fire('pointerdown', { x: 0, y: 0, button, buttons: 2 * button, ...mouse });
      s.fire('pointermove', { x: 30, y: 0, button: -1, buttons: 2 * button, ...mouse });
      expect(s.told()).toEqual(['drag 30,0']);
      s.fire('pointerup', { x: 30, y: 0, button, buttons: 0, ...mouse });
      expect(s.told()).toEqual([]);
    });

    it('end once the left button is up, another still down', () => {
      const s = strokes();
      s.fire('pointerdown', { x: 0, y: 0, ...mouse });
      s.fire('pointermove', { x: 5, y: 0, buttons: 2, ...mouse });
      s.fire('pointermove', { x: 90, y: 0, buttons: 2, ...mouse });
      expect(s.told()).toEqual(['stroke 0,0', 'stroke kept']);
    });

    it('are taken back as a second finger comes down, which pinches, and the finger left does not go on with them', () => {
      const s = strokes();
      s.fire('pointerdown', { x: 100, y: 100 });
      expect(s.told()).toEqual(['stroke 100,100']);
      s.fire('pointermove', { x: 110, y: 100 });
      s.fire('pointerdown', { id: 2, x: 210, y: 100 });
      expect(s.toldNow()).toEqual(['stroke taken back']);
      s.fire('pointermove', { id: 2, x: 310, y: 100 });
      expect(s.told()).toEqual(['pinch 2.00 160,100 > 210,100']);
      s.fire('pointerup', { id: 2, x: 310, y: 100, buttons: 0 });
      s.fire('pointermove', { x: 130, y: 100 });
      s.fire('pointerup', { x: 130, y: 100, buttons: 0 });
      expect(s.told()).toEqual(['pinched 210,100', 'drag 20,0']);
      s.fire('pointerdown', { x: 100, y: 100 });
      expect(s.told()).toEqual(['stroke 100,100']);
    });

    it('are not told of at all when the second finger comes within the first frame', () => {
      const s = strokes();
      s.fire('pointerdown', { x: 100, y: 100 });
      s.fire('pointerdown', { id: 2, x: 210, y: 100 });
      expect(s.told()).toEqual([]);
    });

    it('go on while the wheel zooms', () => {
      const s = strokes();
      s.fire('pointerdown', { x: 5, y: 6, ...mouse });
      s.wheel({ deltaY: -100 });
      expect(s.told()).toEqual(['stroke 5,6', 'zoom 1 at 5,6']);
    });

    it('keep the browser from scrolling by itself with the middle button, but only they do', () => {
      const s = strokes();
      expect([prevented(s.button, 'mousedown', 1), prevented(s.button, 'mousedown', 0)]).toEqual([true, false]);
      expect(prevented(setup().button, 'mousedown', 1)).toBe(false);
    });

    it('keep the menu away wherever a drag ends, and only from a press until just after it', async () => {
      const s = strokes();
      const menu = () => prevented(document.body, 'contextmenu', 2);
      expect(menu()).toBe(false);
      s.fire('pointerdown', { x: 0, y: 0, button: 2, buttons: 2, ...mouse });
      expect(menu()).toBe(true);
      s.fire('pointerup', { x: 900, y: 0, button: 2, buttons: 0, ...mouse });
      expect(menu()).toBe(true);
      await laterTask();
      expect(menu()).toBe(false);

      setup().fire('pointerdown', { x: 0, y: 0, ...mouse });
      expect(menu()).toBe(false);
    });

    it.each(['pointercancel', 'lostpointercapture'])('are kept on %s', type => {
      const s = strokes();
      s.fire('pointerdown', { x: 10, y: 10 });
      s.told();
      s.fire('pointermove', { x: 30, y: 10 });
      firePointer(s.box, type, { x: 0, y: 0 });
      expect(s.toldNow()).toEqual(['stroke 10,10 30,10', 'stroke kept']);
      s.fire('pointermove', { x: 90, y: 10 });
      expect(s.told()).toEqual([]);
    });

    it('of the mouse end as a finger comes down, which begins its own', () => {
      const s = strokes();
      s.fire('pointerdown', { x: 10, y: 10, ...mouse });
      s.fire('pointerdown', { id: 2, x: 200, y: 10, primary: true });
      expect(s.told()).toEqual(['stroke 10,10', 'stroke kept', 'stroke 200,10']);
      s.fire('pointermove', { x: 90, y: 10, ...mouse });
      s.fire('pointerup', { id: 2, x: 200, y: 10, buttons: 0 });
      expect(s.told()).toEqual(['stroke kept']);
    });
  });

  describe.each(['drag', 'stroke'] as const)('with touchScrolls and press %s', press => {
    it.each(['touch', 'pen'] as const)('leaves a %s to the browser, and a tap is a click', type => {
      const s = setup({ press, touchScrolls: true });
      expect(s.box.style.touchAction).toBe('pan-x pan-y');
      s.fire('pointerdown', { x: 0, y: 0, type });
      s.fire('pointerup', { x: 0, y: 0, type, buttons: 0 });
      s.click(1);
      expect(s.state.clicks).toBe(1);
      s.fire('pointerdown', { x: 0, y: 0, type });
      s.fire('pointermove', { x: 30, y: 0, type });
      s.fire('pointercancel', { x: 30, y: 0, type, buttons: 0 });
      expect(s.told()).toEqual([]);
      expect(s.capture).not.toHaveBeenCalled();
    });

    it('pinches with two fingers, from where the first one is by then, and goes on as a drag', () => {
      const s = setup({ press, touchScrolls: true });
      s.fire('pointerdown', { x: 0, y: 0 });
      s.fire('pointermove', { x: 4, y: 0 });
      s.fire('pointerdown', { id: 2, x: 104, y: 0 });
      s.fire('pointermove', { id: 2, x: 204, y: 0 });
      expect(s.told()).toEqual(['pinch 2.00 54,0 > 104,0']);
      s.fire('pointerup', { x: 4, y: 0, buttons: 0 });
      s.fire('pointermove', { id: 2, x: 214, y: 0 });
      expect(s.told()).toEqual(['pinched 104,0', 'drag 10,0']);
    });

    it('takes the mouse as without', () => {
      const s = setup({ press, touchScrolls: true });
      s.fire('pointerdown', { x: 0, y: 0, ...mouse });
      s.fire('pointermove', { x: 30, y: 0, ...mouse });
      expect(s.told()).toEqual([press === 'drag' ? 'drag 30,0' : 'stroke 0,0 30,0']);
    });
  });

  describe('stop', () => {
    it('ends a stroke or a drag, of which nothing more is told until the next press', () => {
      const s = setup({ press: 'stroke' });
      s.fire('pointerdown', { x: 0, y: 0, ...mouse });
      s.gestures.stop();
      expect(s.toldNow()).toEqual(['stroke 0,0', 'stroke kept']);
      s.fire('pointermove', { x: 30, y: 0, ...mouse });
      s.fire('pointerup', { x: 30, y: 0, buttons: 0, ...mouse });
      expect(s.told()).toEqual([]);

      s.gestures.press = 'drag';
      s.fire('pointerdown', { x: 0, y: 0, ...mouse });
      s.fire('pointermove', { x: 30, y: 0, ...mouse });
      s.gestures.stop();
      s.fire('pointermove', { x: 60, y: 0, ...mouse });
      expect(s.told()).toEqual(['drag 30,0']);
    });
  });

  it('tells no zoom after it was stopped from what is told in the same frame', () => {
    const box = document.createElement('div');
    vi.spyOn(box, 'setPointerCapture').mockImplementation(() => undefined);
    const onZoom = vi.fn();
    const nothing = () => undefined;
    const gestures: MapGestures = new MapGestures(box, { onDrag: () => gestures.stop(), onZoom, onPinch: nothing, onPinchEnd: nothing });
    made.push(gestures);
    firePointer(box, 'pointerdown', { x: 0, y: 0, ...mouse });
    firePointer(box, 'pointermove', { x: 30, y: 0, ...mouse });
    fireWheel(box, { deltaY: -100 });
    frame();
    expect(onZoom).not.toHaveBeenCalled();
  });

  describe('dispose', () => {
    it('listens to nothing any more, tells nothing, and puts touch-action back', () => {
      const s = setup();
      expect(s.box.style.touchAction).toBe('none');
      s.fire('pointerdown', { x: 0, y: 0, ...mouse });
      s.fire('pointermove', { x: 30, y: 0, ...mouse });
      s.wheel({ deltaY: -100 });
      s.gestures.dispose();
      expect(s.box.style.touchAction).toBe('');
      s.fire('pointermove', { x: 60, y: 0, ...mouse });
      s.fire('pointerup', { x: 60, y: 0, buttons: 0, ...mouse });
      expect(s.wheel({ deltaY: -100 }).defaultPrevented).toBe(false);
      s.click(1);
      expect(s.state.clicks).toBe(1);
      expect(s.told()).toEqual([]);

      s.box.style.touchAction = 'pan-y';
      s.gestures.dispose();
      s.gestures.stop();
      expect(s.box.style.touchAction).toBe('pan-y');
    });

    it('can come from what is told of the stroke before, as the next press begins', () => {
      const box = document.createElement('div');
      const capture = vi.spyOn(box, 'setPointerCapture').mockImplementation(() => undefined);
      const nothing = () => undefined;
      const gestures = new MapGestures(box, { onDrag: nothing, onZoom: nothing, onPinch: nothing, onPinchEnd: nothing, onStrokeEnd: () => gestures.dispose() });
      gestures.press = 'stroke';
      firePointer(box, 'pointerdown', { x: 0, y: 0, ...mouse });
      firePointer(box, 'pointerdown', { id: 2, x: 0, y: 0, primary: true });
      expect(capture).toHaveBeenCalledOnce();
    });
  });

  it('goes by the frames, the clock and the settings of the window its element is in', () => {
    const own = { frames: [] as FrameRequestCallback[], isAsked: false };
    const ownView = {
      requestAnimationFrame: (callback: FrameRequestCallback) => own.frames.push(callback),
      cancelAnimationFrame: () => own.frames.splice(0),
      performance: { now: () => 5 },
      setTimeout,
      matchMedia: () => {
        own.isAsked = true;
        return { matches: false };
      },
    };
    const owner = document.implementation.createHTMLDocument('Another window');
    Object.defineProperty(owner, 'defaultView', { value: ownView });
    const s = setup({ owner });
    s.wheel({ deltaY: -100 });
    expect(s.told()).toEqual([]);
    own.frames.splice(0)[0](5);
    expect(s.toldNow()).toEqual(['zoom 1 at 5,6']);

    s.fire('pointerdown', { x: 0, y: 0, time: 0 });
    for (const x of [10, 20]) s.fire('pointermove', { x, y: 0, time: x });
    s.fire('pointerup', { x: 20, y: 0, buttons: 0, time: 20 });
    expect(own.isAsked).toBe(true);
    s.toldNow();
    own.frames.splice(0)[0](21);
    expect(s.toldNow()).toEqual(['drag 16,0']);
    s.gestures.dispose();
    expect(own.frames).toEqual([]);
  });
});
