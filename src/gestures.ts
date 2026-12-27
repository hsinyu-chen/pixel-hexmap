/** A point of the window in CSS pixels, as `clientX` and `clientY` of an event. */
export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

/** What is told of the wheel, a mouse, a pen and fingers on a map, each at most once a frame, but for what is left as it ends. */
export interface MapGesturesOptions {
  /** What is under the pointer went on by `by`, held or gliding on after it was let go of. False where the map could not follow ends the glide. */
  onDrag(by: ScreenPoint): boolean | void;
  /** The wheel went `steps` notches further in, or out below 0, about `at`; so did fingers on a touchpad moving apart or together. */
  onZoom(steps: number, at: ScreenPoint): void;
  /** Two fingers make the map `times` as large as it was when they came down, with what was at `from` then now at `to`. */
  onPinch(times: number, from: ScreenPoint, to: ScreenPoint): void;
  /** The pinch told of is over, with what was at its `from` now at `at`. */
  onPinchEnd(at: ScreenPoint): void;
  /** A stroke went on along the line through `points`, the first of them the last one told before. */
  onStroke?(points: readonly ScreenPoint[]): void;
  /** The stroke told of is over; one not `kept` was the beginning of a pinch. */
  onStrokeEnd?(kept: boolean): void;
  /** The browser scrolls with one finger or a pen, as without gestures, and a tap is a click. Two fingers pinch. */
  readonly touchScrolls?: boolean;
}

interface TrailPoint {
  readonly at: ScreenPoint;
  readonly time: number;
}

type Motion =
  | { readonly kind: 'press'; readonly at: ScreenPoint }
  /** The finger is the browser's until a second one comes. */
  | { readonly kind: 'scroll' }
  /** `at` is what was told of, `trail` where the pointer was of late, but not before `trailFrom`. */
  | { readonly kind: 'drag'; at: ScreenPoint; trail: readonly TrailPoint[]; readonly trailFrom: number }
  | { readonly kind: 'pinch'; readonly from: ScreenPoint; readonly spread: number; isTold: boolean }
  /** `points` is where the pointer was since the last frame, from where it was then. */
  | { readonly kind: 'stroke'; points: readonly ScreenPoint[]; isTold: boolean }
  /** `run` is how long the map would have taken at its first speed for the way it went so far. */
  | { readonly kind: 'glide'; readonly velocity: ScreenPoint; readonly since: number; run: number };

/** How far a press moves before it is a drag and no longer a click, in pixels. */
const DRAG_PIXELS = 5;

/** How far the wheel turns for one step, in pixels. A notch turns it 100, or 50 on a screen with 2 pixels to a CSS pixel. */
const WHEEL_PIXELS = 48;
/** The same for a pinch on a touchpad, reported as 100 times the logarithm of its scale: fingers half as far apart again. */
const TOUCHPAD_PINCH_PIXELS = 40;
/** By `deltaMode`: a pixel, a line, of which a notch has 3, and a page. */
const PIXELS_PER_UNIT = [1, 100 / 3, 800] as const;

/** How far back the speed of a finger is measured once it lets go. */
const TRAIL_MS = 100;
/** How long a glide would take at its first speed for the whole way it goes. */
const GLIDE_MS = 325;
/** The speed a glide ends at, in pixels per ms. */
const SLOWEST_GLIDE = 0.02;

/** The most room a scroll bar takes that lies over the content, in pixels. */
const OVERLAY_BAR_PIXELS = 16;

/**
 * Tells what is done to `element`, a map or a box that it scrolls in, with the wheel, a mouse, a pen and fingers, and moves nothing itself.
 * A sideways wheel and the scroll bars stay with the browser. A drag may start on a button on the map; neither that nor the map is then clicked.
 */
export class MapGestures {
  /**
   * What the left button, a pen and one finger do from the next press on. A stroke begins with the press, and a press that
   * is one clicks nothing; the middle and the right button drag meanwhile.
   */
  press: 'drag' | 'stroke' = 'drag';

  /** Where the pointers held on the map are, by their id: at most two. */
  private readonly pointers = new Map<number, ScreenPoint>();
  private motion: Motion | null = null;
  /** The last press became more than a click, or stopped a glide. */
  private isClickless = false;
  /** Keeps the browser's menu away, which may come where the pointer is by then, on the map or not. */
  private menu: AbortController | null = null;

  private readonly turned = { wheel: 0, pinch: 0 };
  /** The steps turned since the last frame. */
  private steps = 0;
  private wheelAt: ScreenPoint = { x: 0, y: 0 };

  private dropFrame: (() => void) | null = null;
  private readonly life = new AbortController();
  private readonly touchActionBefore: string;

  constructor(private readonly element: HTMLElement, private readonly options: MapGesturesOptions) {
    const { signal } = this.life;
    this.touchActionBefore = element.style.touchAction;
    element.style.touchAction = options.touchScrolls ? 'pan-x pan-y' : 'none';
    element.addEventListener('wheel', event => this.turn(event), { passive: false, signal });
    // A page can keep the press on a button of its own from the gestures, and the click after it follows no drag either.
    element.addEventListener('pointerdown', () => {
      if (this.pointers.size === 0) this.isClickless = false;
    }, { capture: true, signal });
    element.addEventListener('pointerdown', event => this.start(event), { signal });
    element.addEventListener('pointermove', event => this.move(event), { signal });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) element.addEventListener(type, event => this.release(event), { signal });
    element.addEventListener('click', event => {
      // A click from the keyboard counts no presses, and follows no drag.
      if (!this.isClickless || event.detail === 0) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, { capture: true, signal });
    element.addEventListener('mousedown', event => {
      // The browser would scroll by itself with the middle button.
      if (event.button === 1 && this.press === 'stroke') event.preventDefault();
    }, { signal });
  }

  /** Ends what is going on, a glide too, as if the pointers were let go of; they do nothing more until the next press. */
  stop(): void {
    this.stopGlide();
    this.letGo();
    this.steps = 0;
  }

  /** Takes the gestures off the element. Nothing more is told, nor that something going on is over. */
  dispose(): void {
    if (this.life.signal.aborted) return;
    this.life.abort();
    this.menu?.abort();
    this.dropFrame?.();
    this.motion = null;
    this.pointers.clear();
    this.steps = 0;
    this.element.style.touchAction = this.touchActionBefore;
  }

  /** The one the element is shown in now: its frames come when that is drawn, and count from the start of its own clock. */
  private get window(): Window {
    return this.element.ownerDocument.defaultView!;
  }

  private turn(event: WheelEvent): void {
    // Firefox reports lines only to a page that reads the mode before the distances.
    const { deltaMode, deltaX, deltaY, ctrlKey, shiftKey } = event;
    this.stopGlide();
    // The browser reports a pinch on a touchpad as a wheel with ctrl held.
    if (!ctrlKey && (shiftKey || Math.abs(deltaX) > Math.abs(deltaY))) return;
    event.preventDefault();
    if (this.motion?.kind === 'pinch') return;
    const [kind, step] = ctrlKey ? ['pinch', TOUCHPAD_PINCH_PIXELS] as const : ['wheel', WHEEL_PIXELS] as const;
    const by = deltaY * (PIXELS_PER_UNIT[deltaMode] ?? 1);
    const turned = by * this.turned[kind] < 0 ? by : this.turned[kind] + by;
    const isWhole = Math.abs(turned) >= step;
    this.turned[kind] = isWhole ? 0 : turned;
    if (!isWhole) return;
    this.steps -= Math.sign(turned);
    this.wheelAt = pointOf(event);
    this.schedule();
  }

  private start(event: PointerEvent): void {
    const wasGliding = this.stopGlide();
    // A primary pointer goes down only with no other of its kind held, so any still listed let go unnoticed.
    if (event.isPrimary) this.letGo();
    if (this.pointers.size === 0) this.isClickless = wasGliding;
    const strokes = this.press === 'stroke';
    if (event.button > (strokes ? 2 : 0) || this.pointers.size === 2 || isOnScrollBar(event, this.element)) return;
    if (this.motion?.kind === 'stroke') this.endStroke(this.motion, false);
    this.flush();
    // Whoever was just told may have taken the gestures off.
    if (this.life.signal.aborted) return;
    const at = pointOf(event);
    this.pointers.set(event.pointerId, at);
    if (this.pointers.size === 2) {
      this.motion = { kind: 'pinch', from: this.middle(), spread: this.spread(), isTold: false };
      this.capture();
      return;
    }
    if (strokes) this.keepMenuAway();
    if (this.options.touchScrolls && event.pointerType !== 'mouse') this.motion = { kind: 'scroll' };
    else if (!strokes || event.button !== 0) this.motion = { kind: 'press', at };
    else {
      this.motion = { kind: 'stroke', points: [at], isTold: false };
      this.capture();
      this.schedule();
    }
  }

  private move(event: PointerEvent): void {
    const { motion } = this;
    if (!motion || !this.pointers.has(event.pointerId)) return;
    // Until the element has captured a mouse or a pen, no event tells that it was let go of outside.
    if (event.buttons === 0 || (motion.kind === 'stroke' && (event.buttons & 1) === 0)) return this.release(event);
    const at = pointOf(event);
    this.pointers.set(event.pointerId, at);
    if (motion.kind === 'scroll') return;
    if (motion.kind === 'press') {
      if (Math.hypot(at.x - motion.at.x, at.y - motion.at.y) <= DRAG_PIXELS) return;
      this.motion = { kind: 'drag', at: motion.at, trail: [{ at, time: event.timeStamp }], trailFrom: 0 };
      this.capture();
    } else if (motion.kind === 'drag' && event.timeStamp >= motion.trailFrom) {
      motion.trail = [...recent(motion.trail, event.timeStamp), { at, time: event.timeStamp }];
    } else if (motion.kind === 'stroke') {
      motion.points = [...motion.points, at];
    }
    this.schedule();
  }

  private release(event: PointerEvent): void {
    // A finger belongs to what it pressed until the element captures it, and that loss bubbles up to here.
    if (event.type === 'lostpointercapture' && event.target !== this.element) return;
    if (!this.pointers.has(event.pointerId)) return;
    this.flush();
    const { motion } = this;
    if (motion?.kind !== 'pinch') {
      this.letGo();
      if (motion?.kind === 'drag' && event.type === 'pointerup' && event.pointerType === 'touch') this.glide(recent(motion.trail, event.timeStamp));
      return;
    }
    this.end();
    this.pointers.delete(event.pointerId);
    const [at] = this.pointers.values();
    // Two fingers hardly leave at once, and what the second still moves is not a flick.
    if (at) this.motion = { kind: 'drag', at, trail: [], trailFrom: event.timeStamp + TRAIL_MS };
  }

  /** Takes the pointers held from the button under them. Before a drag this would keep a click from reaching it. */
  private capture(): void {
    this.isClickless = true;
    for (const id of this.pointers.keys()) this.element.setPointerCapture(id);
  }

  private keepMenuAway(): void {
    this.menu = new AbortController();
    this.element.ownerDocument.addEventListener('contextmenu', event => event.preventDefault(), { signal: this.menu.signal });
  }

  private letGo(): void {
    this.end();
    this.pointers.clear();
    const { menu } = this;
    this.menu = null;
    // On Windows the menu comes right after the button is let go of.
    if (menu) this.window.setTimeout(() => menu.abort());
  }

  /** Tells the rest of the motion going on, and that it is over. */
  private end(): void {
    this.flush();
    const { motion } = this;
    this.motion = null;
    if (motion?.kind === 'stroke') this.endStroke(motion, true);
    if (motion?.kind === 'pinch' && motion.isTold) this.options.onPinchEnd(this.middle());
  }

  private endStroke({ isTold }: Extract<Motion, { kind: 'stroke' }>, kept: boolean): void {
    this.motion = null;
    if (isTold) this.options.onStrokeEnd?.(kept);
  }

  private glide(trail: readonly TrailPoint[]): void {
    const [first, last] = [trail[0], trail[trail.length - 1]];
    if (!first || last.time <= first.time || this.window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const time = last.time - first.time;
    const velocity = { x: (last.at.x - first.at.x) / time, y: (last.at.y - first.at.y) / time };
    this.motion = { kind: 'glide', velocity, since: this.window.performance.now(), run: 0 };
    this.schedule();
  }

  /** Ends a glide going on; whether there was one. */
  private stopGlide(): boolean {
    if (this.motion?.kind !== 'glide') return false;
    this.motion = null;
    return true;
  }

  private schedule(): void {
    if (this.dropFrame) return;
    const { window } = this;
    const frame = window.requestAnimationFrame(now => {
      this.dropFrame = null;
      this.tell(now);
    });
    this.dropFrame = () => {
      window.cancelAnimationFrame(frame);
      this.dropFrame = null;
    };
  }

  /** Tells now what waits for the next frame. */
  private flush(): void {
    if (!this.dropFrame) return;
    this.dropFrame();
    this.tell(this.window.performance.now());
  }

  private tell(now: number): void {
    const { motion, options } = this;
    if (motion?.kind === 'drag') {
      const [at] = this.pointers.values();
      const by = { x: at.x - motion.at.x, y: at.y - motion.at.y };
      motion.at = at;
      if (by.x !== 0 || by.y !== 0) options.onDrag(by);
    } else if (motion?.kind === 'pinch') {
      motion.isTold = true;
      options.onPinch(this.spread() / motion.spread, motion.from, this.middle());
    } else if (motion?.kind === 'stroke') {
      const { points } = motion;
      motion.points = points.slice(-1);
      motion.isTold = true;
      options.onStroke?.(points);
    } else if (motion?.kind === 'glide') this.tellGlide(motion, now);
    const { steps } = this;
    this.steps = 0;
    if (steps !== 0) options.onZoom(steps, this.wheelAt);
  }

  private tellGlide(motion: Extract<Motion, { kind: 'glide' }>, now: number): void {
    const left = Math.exp(-Math.max(0, now - motion.since) / GLIDE_MS);
    const run = GLIDE_MS * (1 - left);
    const on = run - motion.run;
    motion.run = run;
    const { x, y } = motion.velocity;
    // The first frame may be due at the very moment the glide began.
    const isAtEdge = on > 0 && this.options.onDrag({ x: x * on, y: y * on }) === false;
    if (this.motion !== motion) return;
    if (!isAtEdge && Math.hypot(x, y) * left > SLOWEST_GLIDE) this.schedule();
    else this.motion = null;
  }

  /** The point halfway between the two pointers held. */
  private middle(): ScreenPoint {
    const [a, b] = this.pointers.values();
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  /** How far apart the two pointers held are, never 0. */
  private spread(): number {
    const [a, b] = this.pointers.values();
    return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
  }
}

function pointOf({ clientX, clientY }: MouseEvent): ScreenPoint {
  return { x: clientX, y: clientY };
}

/** The end of `trail` that is at most {@link TRAIL_MS} old at `time`. */
function recent(trail: readonly TrailPoint[], time: number): readonly TrailPoint[] {
  return trail.filter(point => time - point.time <= TRAIL_MS);
}

/** Whether a press is on a scroll bar of `element`. One beside the content is outside the client area; one over the content is in it, but presses the box and not the content. */
function isOnScrollBar({ target, offsetX, offsetY }: MouseEvent, element: HTMLElement): boolean {
  const { clientWidth, clientHeight, offsetWidth, offsetHeight, scrollWidth, scrollHeight } = element;
  // An inline element has no client area, nor scroll bars.
  if (target !== element || clientWidth === 0) return false;
  const style = element.ownerDocument.defaultView!.getComputedStyle(element);
  const overlay = (overflow: string, hasMore: boolean, room: number, ...borders: string[]) => {
    const isBeside = borders.reduce((left, border) => left - (parseFloat(border) || 0), room) >= 1;
    return hasMore && !isBeside && ['auto', 'scroll'].includes(overflow) ? OVERLAY_BAR_PIXELS : 0;
  };
  const right = overlay(style.overflowY, scrollHeight > clientHeight, offsetWidth - clientWidth, style.borderLeftWidth, style.borderRightWidth);
  const bottom = overlay(style.overflowX, scrollWidth > clientWidth, offsetHeight - clientHeight, style.borderTopWidth, style.borderBottomWidth);
  return offsetX < 0 || offsetY < 0 || offsetX >= clientWidth - right || offsetY >= clientHeight - bottom;
}
