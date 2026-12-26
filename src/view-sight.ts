import type { PictureSize } from './map-canvases.js';
import type { Box } from './tile-box.js';

/** What of an element is in sight, as shares of its width and height, null for nothing; its size as it is laid out, and how many pixels of the screen that is wide. */
export interface Sight {
  readonly part: Box | null;
  readonly size: PictureSize;
  readonly width: number;
}

/** What is around an element on the page, past the edge of a shadow tree too. */
function holderOf({ assignedSlot, parentElement, parentNode }: Element): Element | null {
  return assignedSlot ?? parentElement ?? (parentNode as Partial<ShadowRoot> | null)?.host ?? null;
}

/** What is heard of a page. */
interface Hearing {
  readonly document: Document;
  readonly over: AbortController;
  readonly resizes: ResizeObserver;
  readonly moves: MutationObserver;
  readonly entries: IntersectionObserver;
  readonly watched: Set<Element>;
  readonly followed: Set<Node>;
}

/** Tells what of `element` is in sight, and from the first look on when that can have changed: something around it scrolled or took another size, it came into sight, or it is in another window now. */
export class SightWatcher {
  private hearing: Hearing | null = null;

  constructor(private readonly element: HTMLElement, private readonly onChange: () => void) {}

  look(): Sight {
    const { element } = this;
    this.hear(element.ownerDocument);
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
    // Unlike its box on the screen this goes by no `transform`: one can end with nothing that tells of it, as that of a dialog that opens.
    const size = { width: parseFloat(layout?.width ?? '') || width, height: parseFloat(layout?.height ?? '') || height };
    const isSeen = part.right > part.left && part.bottom > part.top;
    return {
      part: isSeen ? { left: (part.left - left) / width, top: (part.top - top) / height, right: (part.right - left) / width, bottom: (part.bottom - top) / height } : null,
      size,
      width: size.width * (element.currentCSSZoom ?? 1) * (window?.devicePixelRatio ?? 1),
    };
  }

  end(): void {
    this.hearing?.over.abort();
    this.hearing?.resizes.disconnect();
    this.hearing?.moves.disconnect();
    this.hearing?.entries.disconnect();
    this.hearing = null;
  }

  private hear(document: Document): void {
    if (this.hearing?.document === document) return;
    this.end();
    const window = document.defaultView;
    const over = new AbortController();
    // That of another window tells of nothing while nobody can see that one.
    const resizes = new (window?.ResizeObserver ?? ResizeObserver)(this.onChange);
    const moves = new MutationObserver(() => {
      if (this.element.ownerDocument !== document) this.onChange();
    });
    // Of what a `transform` brings into sight, such as a panel that slides in, nothing else tells.
    const entries = new (window?.IntersectionObserver ?? IntersectionObserver)(this.onChange);
    entries.observe(this.element);
    this.hearing = { document, over, resizes, moves, entries, watched: new Set(), followed: new Set() };
    this.follow(document);
    // Also comes when the page is on another screen or zoomed.
    window?.addEventListener('resize', this.onChange, { signal: over.signal });
  }

  /** Watching one that is watched already would tell of a change each time. */
  private watch(element: Element): void {
    const root = element.getRootNode();
    if ('host' in root) this.follow(root);
    const { watched, resizes, moves } = this.hearing!;
    if (watched.has(element)) return;
    watched.add(element);
    resizes.observe(element);
    moves.observe(element, { childList: true });
  }

  /** Hears of all that scrolls in `root`: the scrolling of an element passes by only on the way down, and not outside the shadow tree it is in. */
  private follow(root: Node): void {
    const { followed, over, moves } = this.hearing!;
    if (followed.has(root)) return;
    followed.add(root);
    moves.observe(root, { childList: true });
    root.addEventListener('scroll', this.onChange, { capture: true, passive: true, signal: over.signal });
  }
}
