/** `value` raised to `min` and lowered to `max`. */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Throws where one of `counts` is no whole number from `least` on, saying which by its name. */
export function assertWhole(counts: Readonly<Record<string, number>>, least: number): void {
  for (const [name, count] of Object.entries(counts)) {
    if (!Number.isInteger(count) || count < least) throw new Error(`\`${name}\` is ${String(count)}; it takes a whole number from ${least}.`);
  }
}

/** Whether `value` is an object that is not an array. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** `of` for the whole numbers from 0, asked once for each: what it gave is given again. It never gives undefined. */
export function remembered<T>(of: (key: number) => T): (key: number) => T {
  const known: T[] = [];
  return key => {
    const found = known[key];
    return found === undefined ? known[key] = of(key) : found;
  };
}

/** `of` for keys of any kind, asked again only for what was forgotten: all of it, whenever there are `most`. It never gives undefined. */
export function recalled<K, T>(most: number, of: (key: K) => T): (key: K) => T {
  const known = new Map<K, T>();
  return key => {
    let found = known.get(key);
    if (found === undefined) {
      if (known.size >= most) known.clear();
      known.set(key, found = of(key));
    }
    return found;
  };
}

/** `items` each with the part of all of them, by their `counts`, that is this one or one before it. */
export function shared<T>(items: readonly T[], counts: readonly number[]): (T & { readonly upTo: number })[] {
  const total = counts.reduce((sum, count) => sum + count, 0);
  let sum = 0;
  return items.map((item, i) => ({ ...item, upTo: (sum += counts[i]) / total }));
}

/** The one of `items` that `chance`, from 0 to 1, falls on. */
export function chosen<T extends { readonly upTo: number }>(items: readonly T[], chance: number): T {
  return items.find(({ upTo }) => chance < upTo) ?? items[items.length - 1];
}
