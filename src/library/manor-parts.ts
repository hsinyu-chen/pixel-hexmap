import type { TilePicture, TileProp } from '../tile-recipe.js';
import { grouped } from './place-parts.js';
import { pixelPicture } from './tile-parts.js';

/** A house with what lies in front of it: pictures put together as in {@link grouped}. */
export function estate(name: string, ...parts: readonly (readonly [picture: TilePicture, x: number, y: number])[]): TileProp {
  return { name, amount: 1, grows: false, ...grouped(...parts) };
}

type PondLetter = 's' | 'o' | 'l' | 'w' | 'd';
type FountainLetter = 'o' | 'l' | 'm' | 's' | 'w' | 'd';

/** A pond with a rim of stone. Letters: `s` stone, `o` the edge of the water, `l`, `w` and `d` water from light to dark; `shines` has the colour at night of those lit then. */
export function pond(palette: Readonly<Record<PondLetter, string>>, shines?: Readonly<Partial<Record<PondLetter, string>>>): TilePicture {
  return pixelPicture(palette, [
    '..ssssssss..',
    '.soooooooss.',
    'sowwllwwwwos',
    'sodwwwwllwos',
    '.soddwwwwos.',
    '..ssssssss..',
  ], shines);
}

/** A fountain between two clipped trees. Letters: `o` outline, `l` and `m` leaves, `s` stone, `w` and `d` water; `shines` has the colour at night of those lit then. */
export function fountain(palette: Readonly<Record<FountainLetter, string>>, shines?: Readonly<Partial<Record<FountainLetter, string>>>): TilePicture {
  return pixelPicture(palette, [
    '...o......ww......o...',
    '..olo....wddw....olo..',
    '..olo....wssw....olo..',
    '.olmmo.osdwwdso.olmmo.',
    '.olmmo.sdwddwds.olmmo.',
    '..ooo..osssssso..ooo..',
  ], shines);
}

/** A pool with straight sides. Letters: `s` its rim, `l`, `w` and `d` water from light to dark. */
export function pool(palette: Readonly<Record<'s' | 'l' | 'w' | 'd', string>>): TilePicture {
  return pixelPicture(palette, [
    'ssssssssssss',
    'sdddddddddds',
    'sdwllwwwwwws',
    'sdwwwwwllwws',
    'ssssssssssss',
  ]);
}
