import { hash, noise } from '../tile-noise.js';
import { FACE } from './house-plan.js';
import { lit, rgb, toned, type Color, type Texture } from './room-canvas.js';

/** What is under foot and on walls. `x` and `y` of a floor are those of the plan, `y` of a wall is counted from its upper edge. */

const mod = (value: number, by: number) => (value % by + by) % by;

/** One of three shades of a colour for each piece of a floor. */
function shades(color: Color, by = 0.06): (roll: number) => ReturnType<typeof rgb> {
  const all = [toned(color, 1 - by), rgb(color), toned(color, 1 + by)];
  return roll => all[Math.min(2, Math.floor(roll * 3))];
}

export function planks(color: Color, joint: Color, high = 5, long = 34): Texture {
  const [of, line, grain] = [shades(color), rgb(joint), toned(color, 0.9)];
  return (x, y) => {
    const row = Math.floor(y / high);
    const at = x + Math.floor(hash(row, 0, 7) * 97);
    if (mod(y, high) === high - 1 || mod(at, long) === 0) return line;
    return hash(x >> 2, y, 5) > 0.9 ? grain : of(hash(Math.floor(at / long), row, 3));
  };
}

export function slabs(color: Color, joint: Color, [wide, high]: readonly [number, number] = [14, 9]): Texture {
  const [of, line, spot] = [shades(color, 0.07), rgb(joint), toned(color, 1.14)];
  return (x, y) => {
    const row = Math.floor(y / high);
    const at = x + mod(row, 2) * (wide >> 1);
    if (mod(y, high) === high - 1 || mod(at, wide) === 0) return line;
    return hash(x, y, 9) > 0.95 ? spot : of(hash(Math.floor(at / wide), row, 4));
  };
}

export function tiles(color: Color, other: Color, joint: Color, size = 8): Texture {
  const [a, b, line] = [rgb(color), rgb(other), rgb(joint)];
  return (x, y) => (mod(x, size) === 0 || mod(y, size) === 0 ? line : mod(Math.floor(x / size) + Math.floor(y / size), 2) ? a : b);
}

export function plates(color: Color, joint: Color, [wide, high]: readonly [number, number] = [24, 16]): Texture {
  const [of, line, light, rivet] = [shades(color, 0.03), rgb(joint), toned(color, 1.16), toned(color, 0.68)];
  return (x, y) => {
    const [at, row] = [mod(x, wide), mod(y, high)];
    if (at === 0 || row === 0) return line;
    if (at === 1 || row === 1) return light;
    if ((at === 3 || at === wide - 3) && (row === 3 || row === high - 3)) return rivet;
    return of(hash(Math.floor(x / wide), Math.floor(y / high), 2));
  };
}

export function grating(bar: Color, under: Color): Texture {
  const [light, dark, deep] = [rgb(bar), toned(under, 1.1), rgb(under)];
  return (x, y) => (mod(x, 6) === 0 || mod(y, 6) === 0 ? light : mod(y, 6) === 1 || mod(x, 6) === 1 ? dark : deep);
}

export function carpet(color: Color): Texture {
  const [plain, dark] = [rgb(color), toned(color, 0.93)];
  return (x, y) => (mod(x + y, 4) === 0 || mod(x - y, 4) === 0 ? dark : plain);
}

/** A floor with cracks that something shines through. */
export function cracked(floor: Texture, glow: Color, share = 0.045): Texture {
  const [hot, warm] = [lit(glow), lit(toned(glow, 0.55), 0.5)];
  return (x, y) => {
    const off = Math.abs(noise(x / 17, y / 13, 21) + 0.35 * noise(x / 5, y / 5, 22) - 0.68);
    return off < share * 0.45 ? hot : off < share ? warm : floor(x, y);
  };
}

/** Open ground with tufts, stones or ripples on it. */
export function ground(color: Color, tuft: Color, { share = 0.1, stone }: { readonly share?: number; readonly stone?: Color } = {}): Texture {
  const [plain, light, dark, blade] = [rgb(color), toned(color, 1.07), toned(color, 0.93), rgb(tuft)];
  const rock = stone === undefined ? null : rgb(stone);
  return (x, y) => {
    const [col, row] = [Math.floor(x / 9), Math.floor(y / 7)];
    const [at, down] = [mod(x, 9) - 3, mod(y, 7) - 2];
    const roll = hash(col, row, 31);
    if (roll < share && (down === 0 && (at === 0 || at === 2) || down === 1 && at === 1)) return blade;
    if (rock && roll > 0.96 && down >= 0 && down < 2 && at >= 0 && at < 3) return down === 0 ? toned(rock, 1.2) : rock;
    const patch = noise(x / 23, y / 15, 32) + (hash(x >> 1, y, 33) - 0.5) * 0.2;
    return patch > 0.68 ? light : patch < 0.3 ? dark : plain;
  };
}

/** What is around a cellar. */
export const EARTH = ground('#3d332c', '#2b2420', { stone: '#564b43' });

const [STARS, VOID] = [['#ffffff', '#8fa4c4', '#3f4d6c'].map(color => lit(color)), rgb('#0d1220')];
/** The void between the stars. */
export function stars(x: number, y: number): ReturnType<typeof rgb> {
  const roll = hash(x, y, 77);
  return roll > 0.9975 ? STARS[0] : roll > 0.994 ? STARS[1] : roll > 0.99 ? STARS[2] : VOID;
}

/** What a wall has at its foot and on its upper edge, over what it is else. */
function trimmed(wall: Texture, { foot, top, high = 4 }: { readonly foot: Color; readonly top: Color; readonly high?: number }): Texture {
  const [line, base, edge] = [toned(foot, 0.62), rgb(foot), rgb(top)];
  return (x, y) => (y >= FACE - high ? y === FACE - high ? line : base : y < 1 ? edge : wall(x, y));
}

/** Plaster, between posts where there are any. */
export function plaster(color: Color, { foot, post, apart = 26 }: { readonly foot: Color; readonly post?: Color; readonly apart?: number }): Texture {
  const [plain, spot] = [rgb(color), toned(color, 0.94)];
  const [beam, side] = post === undefined ? [null, null] : [rgb(post), toned(post, 0.65)];
  return trimmed((x, y) => {
    if (beam && mod(x, apart) < 3) return mod(x, apart) === 2 ? side : beam;
    return hash(x >> 1, y, 8) > 0.9 ? spot : plain;
  }, { foot, top: post ?? toned(color, 0.85), high: post === undefined ? 3 : 4 });
}

export function stones(color: Color, joint: Color, foot: Color, size: readonly [number, number] = [12, 6]): Texture {
  return trimmed(slabs(color, joint, size), { foot, top: toned(color, 0.7), high: 3 });
}

/** Boards that go up. */
export function boards(color: Color, joint: Color, foot: Color, wide = 6): Texture {
  const [of, line] = [shades(color, 0.07), rgb(joint)];
  return trimmed((x, y) => (mod(x, wide) === 0 ? line : hash(x, y >> 2, 11) > 0.93 ? toned(color, 0.88) : of(hash(Math.floor(x / wide), 0, 12))), { foot, top: joint, high: 3 });
}

/** Plaster over a panel of wood with lines in it. */
export function panelled(color: Color, wood: Color, apart = 30): Texture {
  const [upper, lower] = [plaster(color, { foot: wood, post: wood, apart }), [rgb(wood), toned(wood, 1.16), toned(wood, 0.72)]];
  return (x, y) => {
    if (y < FACE - 10 || mod(x, apart) < 3) return upper(x, y);
    if (y === FACE - 10 || y === FACE - 1) return lower[2];
    return mod(x, 6) === 3 || y === FACE - 6 ? lower[1] : lower[0];
  };
}

/** Panels with a line of light or of colour. */
export function panels(color: Color, line: Color, foot: Color, apart = 30): Texture {
  const [upper, lower, joint, light, glow] = [toned(color, 1.15), rgb(color), toned(color, 0.66), toned(color, 1.5), rgb(line)];
  return trimmed((x, y) => {
    const at = mod(x, apart);
    if (at < 2) return at ? light : joint;
    return y === 2 ? light : y === 9 ? glow : y < 9 ? upper : lower;
  }, { foot, top: joint, high: 4 });
}

/** Sheets of metal with rust on them. */
export function sheets(color: Color, rust: Color, foot: Color): Texture {
  const [light, plain, dark, stain] = [toned(color, 1.12), rgb(color), toned(color, 0.8), rgb(rust)];
  return trimmed((x, y) => (noise(x / 9, y / 6, 41) > 0.64 ? toned(stain, mod(x, 5) === 0 ? 0.8 : 1) : mod(x, 5) === 0 ? dark : mod(x, 5) === 2 ? light : plain), { foot, top: dark, high: 3 });
}

/** A wall with a band of a pattern on it. */
export function banded(wall: Texture, band: Color, other: Color): Texture {
  const [a, b] = [rgb(band), rgb(other)];
  return (x, y) => (y < 8 || y > 11 ? wall(x, y) : y === 8 || y === 11 ? a : mod(x + (y === 9 ? 0 : 2), 4) < 2 ? b : a);
}
