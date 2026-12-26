/** What a test sets of a pointer event: `id` 1, a finger and the only one held by default. */
export interface PointerAt {
  readonly id?: number;
  readonly x: number;
  readonly y: number;
  readonly type?: 'mouse' | 'touch' | 'pen';
  readonly button?: number;
  readonly buttons?: number;
  readonly primary?: boolean;
  /** When it happened, in ms. */
  readonly time?: number;
}

/** Dispatches a pointer event on `target` as a browser does. */
export function firePointer(target: Element, type: string, { id = 1, x, y, type: pointerType = 'touch', button = 0, buttons = 1, primary = id === 1, time }: PointerAt): void {
  const event = new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, clientX: x, clientY: y, pointerType, button, buttons, isPrimary: primary });
  const { left, top } = target.getBoundingClientRect();
  Object.defineProperties(event, { offsetX: { value: x - left }, offsetY: { value: y - top }, ...(time !== undefined && { timeStamp: { value: time } }) });
  target.dispatchEvent(event);
}

/** Dispatches a wheel event on `target` and returns it; happy-dom's own knows neither the cursor nor the keys held. */
export function fireWheel(target: Element, init: WheelEventInit): WheelEvent {
  const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...init });
  for (const key of ['clientX', 'clientY', 'ctrlKey', 'shiftKey'] as const) Object.defineProperty(event, key, { value: init[key] ?? (key.startsWith('client') ? 0 : false) });
  target.dispatchEvent(event);
  return event;
}

/** Holds the frames `view` is asked for; the function it returns runs those asked for so far at the time `now` gives. */
export function fakeFrames(view: Window, now: () => number): () => void {
  const pending = new Map<number, FrameRequestCallback>();
  let nextId = 1;
  view.requestAnimationFrame = callback => {
    pending.set(nextId, callback);
    return nextId++;
  };
  view.cancelAnimationFrame = id => void pending.delete(id);
  return () => {
    const due = [...pending.values()];
    pending.clear();
    for (const callback of due) callback(now());
  };
}
