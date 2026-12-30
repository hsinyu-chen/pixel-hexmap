import { BEACON_ROWS, BRIDGE_END_ROWS, BRIDGE_MIDDLE_PARTS, BRIDGE_PIER_ROWS, DOME_ROWS, GATE_ROOF, LAMP_ROWS, WARNING, type PartPicture } from './library/bridge-parts.js';
import { LIT, type BridgeLook } from './tile-look.js';
import { BLACK, colorOf, mixed, rgbOf, type Rgb } from './tile-pixels.js';
import { drawScaled, fittedTo, type Drawn } from './tile-sprite.js';

/** The pictures of what stands on a bridge, made ready to put down; null for what it does not have. */
export interface BridgeParts {
  readonly ends: Drawn | null;
  readonly middle: Drawn | null;
  readonly piers: Drawn | null;
  readonly lamp: Drawn | null;
  readonly beacon: Drawn | null;
  readonly gateRoof: Drawn;
  readonly dome: Drawn;
}

const whole = (rows: readonly string[]): PartPicture => [{ x: 0, y: 0, rows }];

/** Those of a bridge that looks like `look`, for a map of `side` pixels a cell that draws them `widens` times as large. */
export function partsOf({ body, trim, roof, lamp, shines, ends, middle, piers }: BridgeLook, side: number, widens: number): BridgeParts {
  const colors: Readonly<Record<string, Rgb>> = {
    o: mixed(body, BLACK, 0.68), L: mixed(body, LIT, 0.45), f: body, s: mixed(body, BLACK, 0.24), S: mixed(body, BLACK, 0.24),
    R: mixed(roof, LIT, 0.28), r: roof, d: mixed(roof, BLACK, 0.26), b: roof, B: mixed(roof, LIT, 0.55),
    t: trim, T: mixed(trim, BLACK, 0.3),
    k: lamp ? mixed(lamp, BLACK, 0.12) : mixed(body, BLACK, 0.55), y: lamp ?? mixed(body, BLACK, 0.4),
  };
  const palette = Object.fromEntries(Object.entries(colors).map(([key, color]) => [key, colorOf(color)]));
  const lit = lamp && colorOf(lamp);
  const drawn = (pieces: PartPicture, light = lit): Drawn => {
    const [width, height] = [Math.max(...pieces.map(({ x, rows }) => x + rows[0].length)), Math.max(...pieces.map(({ y, rows }) => y + rows.length))];
    const own = light ? { palette: { ...palette, y: light }, shines: { k: light, y: light } } : { palette };
    return fittedTo(drawScaled({ width, height, shapes: pieces.map(piece => ({ kind: 'pixels', ...piece, ...own })) }, body, rgbOf, widens), side);
  };
  return {
    ends: ends ? drawn(whole(BRIDGE_END_ROWS[ends])) : null,
    middle: middle && middle !== 'signs' ? drawn(BRIDGE_MIDDLE_PARTS[middle]) : null,
    piers: piers ? drawn(whole(BRIDGE_PIER_ROWS[piers])) : null,
    lamp: lamp ? drawn(whole(LAMP_ROWS)) : null,
    beacon: lamp ? drawn(whole(BEACON_ROWS), shines ? lit : WARNING) : null,
    gateRoof: drawn(GATE_ROOF),
    dome: drawn(whole(DOME_ROWS)),
  };
}
