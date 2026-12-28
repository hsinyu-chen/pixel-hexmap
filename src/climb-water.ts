import { put, type Canvas, type Rock } from './climb-canvas.js';
import { OPEN, type Cover } from './climb-strip.js';
import type { TileLook } from './tile-look.js';
import { noise } from './tile-noise.js';
import { mixed } from './tile-pixels.js';
import { SHADE } from './tile-summits.js';

/** How dark the shade of the mountains over a water is, and how much of it lies on the pixel right below them and on the next. */
const SHADED = { dark: 0.45, first: 0.85, second: 0.4 } as const;
/** The white along the rocks and on the waves between them: from which noise on there is some, and how white it is. */
const FOAM = { salt: 156, shore: { from: 0.3, white: 0.85 }, wave: { from: 0.8, white: 0.6 } } as const;

/** Draws a water between mountains, which goes on in the `others`: in their shade along the north, white here and there along its rocks, with a dark line of those around it but where it goes over into flat land. The line around the others is drawn with them: here it would lie on what stands in front of them. */
export function drawWater(to: Canvas, water: Cover, others: Cover, look: TileLook, rock: Rock): void {
  const { pixels: { width, height }, left, top, unit } = to;
  const isIn = (i: number, j: number) => i >= 0 && j >= 0 && i < width && j < height;
  const isOwn = (i: number, j: number) => isIn(i, j) && water.isCovered(j * width + i);
  const isRock = (i: number, j: number) => !isIn(i, j) || !(water.isCovered(j * width + i) || others.isCovered(j * width + i) || water.mask[j * width + i] & OPEN);
  const shade = mixed(look.base, SHADE, SHADED.dark);
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const at = j * width + i;
      if (!water.isCovered(at)) {
        if (!isRock(i, j)) continue;
        if (isOwn(i, j + 1)) put(to, at, rock.line);
        else if (isOwn(i, j - 1) || isOwn(i - 1, j) || isOwn(i + 1, j)) put(to, at, rock.dim);
        continue;
      }
      const [x, y] = [Math.floor((left + i + 0.5) / unit), Math.floor((top + j + 0.5) / unit)];
      const color = look.ground(x, y, 0);
      if (isRock(i, j - 1)) put(to, at, mixed(color, shade, SHADED.first));
      else if (unit === 1 && isRock(i, j - 2)) put(to, at, mixed(color, shade, SHADED.second));
      else {
        const isShore = isRock(i, j + 1) || isRock(i - 1, j) || isRock(i + 1, j);
        const { from, white } = isShore ? FOAM.shore : FOAM.wave;
        const swell = isShore ? noise(x / 2.2, y / 2.2, FOAM.salt) : noise(x / 5, y / 1.4, FOAM.salt);
        put(to, at, swell > from ? mixed(color, look.bank.foam, white) : color);
      }
    }
  }
}
