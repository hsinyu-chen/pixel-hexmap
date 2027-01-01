/** One of some choices by the look of a thing. Of two that go by the same one, the second is free of the first when it is taken `after` as many as that has. */
export function byLook<T>(choices: readonly T[], look: number, after = 1): T {
  return choices[Math.floor(look / after) % choices.length];
}

/** The colours that a style makes its pieces in. */
export interface Paint {
  readonly wood: string;
  readonly dark: string;
  readonly pale: string;
  readonly metal: string;
  readonly trim: string;
  readonly stone: string;
  readonly cloth: string;
  readonly cloth2: string;
  readonly linen: string;
  readonly white: string;
  readonly leaf: string;
  /** What burns, or else glows, from its middle to its edge. */
  readonly fire: readonly [string, string, string];
  /** What screens and machines shine in. */
  readonly signal: string;
  /** Whether it is lit by candles, or by lamps. */
  readonly hasCandles: boolean;
}
