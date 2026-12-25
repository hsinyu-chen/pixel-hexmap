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
