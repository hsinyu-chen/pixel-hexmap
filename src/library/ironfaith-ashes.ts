import { colorOf, lightness, mixed, rgbOf } from '../tile-pixels.js';
import type { TilePicture } from '../tile-recipe.js';
import { BONE, BRASS, FIRE, IRON, LAMP, SHADE } from './ironfaith-paint.js';

/** What bright colours turn into, from dark to light. */
const ASHES = {
  iron: [IRON.o, SHADE, IRON.d, IRON.m, IRON.l, IRON.h],
  bone: [IRON.o, '#3b3630', '#6b6153', BONE.B, BONE.b],
  blood: [IRON.o, '#5a1f29', '#972c34', '#c9685a'],
  lamp: ['#3d2a1a', BRASS.G, LAMP.n, LAMP.y, FIRE.F],
  dead: ['#1b1d1a', '#3b4036', '#6b675f', '#948d70', '#c9c09a'],
  water: ['#182630', '#273a42', '#456068', '#7fa09e', '#c3d2cb'],
};

/** Which of them a colour turns into, by its hue. */
function ashOf(color: string): readonly string[] {
  const [r, g, b] = rgbOf(color);
  const most = Math.max(r, g, b);
  const span = most - Math.min(r, g, b);
  if (lightness([r, g, b]) < 45) return ASHES.iron;
  if (span < most * 0.16) return r >= b + 8 ? ASHES.bone : ASHES.iron;
  const hue = 60 * (most === r ? (g - b) / span : most === g ? (b - r) / span + 2 : (r - g) / span + 4);
  if (hue < 17 || hue > 245) return ASHES.blood;
  if (hue < 58) return most > 200 && span > most * (most > 245 ? 0.28 : 0.55) ? ASHES.lamp : ASHES.bone;
  return hue < 165 ? ASHES.dead : span < most * 0.3 ? ASHES.iron : ASHES.water;
}

/** `color` as light as it is, in soot, bone and rust. */
function ashenColor(color: string): string {
  const ash = ashOf(color);
  const at = lightness(rgbOf(color)) / 255 * (ash.length - 1);
  const below = Math.min(ash.length - 2, Math.floor(at));
  return colorOf(mixed(rgbOf(ash[below]), rgbOf(ash[below + 1]), at - below));
}

/** A picture of pixels in the colours of the style. */
export function ashen(picture: TilePicture): TilePicture {
  const paint = (palette: Readonly<Record<string, string>>) => Object.fromEntries(Object.entries(palette).map(([letter, color]) => [letter, ashenColor(color)]));
  return { ...picture, shapes: picture.shapes.map(shape => (shape.kind === 'pixels' ? { ...shape, palette: paint(shape.palette), ...(shape.shines && { shines: paint(shape.shines) }) } : shape)) };
}
