import type { PictureSize } from './map-canvases.js';
import type { Box } from './tile-box.js';

/** What of an element is in sight, as shares of its width and height, null for nothing; its size as it is laid out, and how many pixels of the screen it is wide. */
export interface Sight {
  readonly part: Box | null;
  readonly size: PictureSize;
  readonly width: number;
}

/** What is around an element on the page, past the edge of a shadow tree too. */
function holderOf({ assignedSlot, parentElement, parentNode }: Element): Element | null {
  return assignedSlot ?? parentElement ?? (parentNode as Partial<ShadowRoot> | null)?.host ?? null;
}

/** Tells what of `element` is in sight, and when that can have changed: something around it scrolled or took another size. */
export class SightWatcher {
  private readonly over = new AbortController();
  private readonly resizes: ResizeObserver;
  private readonly watched = new Set<Element>();
  private readonly followed = new Set<Node>();

  constructor(private readonly element: HTMLElement, private readonly onChange: () => void) {
    this.resizes = new ResizeObserver(onChange);
    const { signal } = this.over;
    const document = element.ownerDocument;
    this.follow(document);
    // Also comes when the page is on another screen or zoomed.
    document.defaultView?.addEventListener('resize', onChange, { signal });
  }

  look(): Sight {
    const { element } = this;
    const { defaultView: window, documentElement: page } = element.ownerDocument;
    const { left, top, right, bottom, width, height } = element.getBoundingClientRect();
    let part: Box = { left: Math.max(left, 0), top: Math.max(top, 0), right: Math.min(right, page.clientWidth), bottom: Math.min(bottom, page.clientHeight) };
    const isScroller = (around: Element) => /auto|scroll|hidden|clip/.test(window?.getComputedStyle(around).overflow ?? '');
    this.watch(element);
    for (let around = holderOf(element); around; around = holderOf(around)) {
      this.watch(around);
      // The page itself scrolls under the window, and gives the `overflow` of its body to that where it has none of its own.
      if (around === page || !isScroller(around) || (around === element.ownerDocument.body && !isScroller(page))) continue;
      const box = around.getBoundingClientRect();
      const [x, y] = [box.left + around.clientLeft, box.top + around.clientTop];
      part = { left: Math.max(part.left, x), top: Math.max(part.top, y), right: Math.min(part.right, x + around.clientWidth), bottom: Math.min(part.bottom, y + around.clientHeight) };
    }
    const layout = window?.getComputedStyle(element);
    const isSeen = part.right > part.left && part.bottom > part.top;
    return {
      part: isSeen ? { left: (part.left - left) / width, top: (part.top - top) / height, right: (part.right - left) / width, bottom: (part.bottom - top) / height } : null,
      // Unlike its box on the screen this goes by no `transform`, such as one of a gesture that goes on.
      size: { width: parseFloat(layout?.width ?? '') || width, height: parseFloat(layout?.height ?? '') || height },
      width: width * (window?.devicePixelRatio ?? 1),
    };
  }

  end(): void {
    this.over.abort();
    this.resizes.disconnect();
  }

  /** Watching one that is watched already would tell of a change each time. */
  private watch(element: Element): void {
    const root = element.getRootNode();
    if ('host' in root) this.follow(root);
    if (this.watched.has(element)) return;
    this.watched.add(element);
    this.resizes.observe(element);
  }

  /** Hears of all that scrolls in `root`: the scrolling of an element passes by only on the way down, and not outside the shadow tree it is in. */
  private follow(root: Node): void {
    if (this.followed.has(root)) return;
    this.followed.add(root);
    root.addEventListener('scroll', this.onChange, { capture: true, passive: true, signal: this.over.signal });
  }
}
