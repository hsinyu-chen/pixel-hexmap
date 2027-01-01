import { hash, noise } from '../tile-noise.js';
import { lit, rgb, toned, type Color, type Texture } from './room-canvas.js';
import type { RoomLook } from './room-looks.js';
import { EARTH, ground, slabs, stars } from './textures.js';

/** What can be around a house, whatever its style is. */
export const AROUNDS = ['grass', 'street', 'earth', 'water', 'space'] as const;
export type Around = typeof AROUNDS[number];

/** Water with short waves on it. */
function water(color: Color, crest: Color): Texture {
  const [plain, light, dark, wave, glint] = [rgb(color), toned(color, 1.07), toned(color, 0.92), rgb(crest), lit(toned(crest, 1.15), 0.3)];
  return (x, y) => {
    const row = Math.floor(y / 6);
    const at = x + Math.floor(hash(row, 0, 51) * 60);
    const [column, along] = [Math.floor(at / 14), (at % 14 + 14) % 14];
    const roll = hash(column, row, 52);
    const down = (y % 6 + 6) % 6;
    if (roll > 0.72 && (down === 3 && along > 2 && along < 9 || down === 2 && along > 4 && along < 7)) return roll > 0.97 ? glint : wave;
    const patch = noise(x / 31, y / 17, 53);
    return patch > 0.64 ? light : patch < 0.34 ? dark : plain;
  };
}

const TEXTURES: Readonly<Record<Around, Texture>> = {
  grass: ground('#6aa548', '#8cc763', { share: 0.16 }),
  street: slabs('#8a8883', '#6b6965', [16, 10]),
  earth: EARTH,
  water: water('#3d7ea6', '#8cc4dc'),
  space: stars,
};

/** What is around a floor: under the ground there is earth, unless the whole house is in water or among the stars. */
export function groundOf(look: Pick<RoomLook, 'ground' | 'under'>, isUnder: boolean, around?: Around): Texture {
  if (isUnder && around !== 'water' && around !== 'space') return around ? EARTH : look.under;
  return around ? TEXTURES[around] : look.ground;
}
