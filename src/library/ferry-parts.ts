import type { FerryForm } from '../tile-terms.js';

/** The pictures of a boat, always from its side: as one sees it from close by, and from far away, where that would be a blot. */
export interface BoatRows {
  readonly whole: readonly string[];
  readonly small: readonly string[];
}

/**
 * The boats of ferries, each in the colours of its own: `o` its outline, `L`, `f` and `s` its hull from light to dark, `t` and `T` the band along it, `R`, `r` and `d` its roof,
 * `c` and `C` its sail, `k` a window, and `y` a lamp.
 */
export const BOAT_ROWS: Readonly<Record<FerryForm, BoatRows>> = {
  sail: {
    whole: [
      '.....o.....',
      '..ooooooo..',
      '..occcCCo..',
      '..orrrddo..',
      '..occcCCo..',
      '..ooooooo..',
      'o....o....o',
      'oLoooooooLo',
      '.oLffffsso.',
      '..ottttTo..',
      '...ooooo...',
    ],
    small: [
      '...o....',
      '.occcCo.',
      '.orrrdo.',
      '.occcCo.',
      'o..oo..o',
      'oLffffso',
      '.oooooo.',
    ],
  },
  lateen: {
    whole: [
      '.......oo..',
      '......oco..',
      '....oocCo..',
      '...occcCo..',
      '..occccCo..',
      '.orrrrddo..',
      '.oooooooo..',
      'o.....o..oo',
      'oLoooooooLo',
      '.oLffffsso.',
      '..oooooooo.',
    ],
    small: [
      '....oo..',
      '...oco..',
      '..occo..',
      '.occCo..',
      'orrrdo.o',
      'oLfffoso',
      '.oooooo.',
    ],
  },
  canopy: {
    whole: [
      '....ooooo...',
      '...oRrRrdo..',
      'o..orRrRdo.y',
      'oLoooooooooo',
      '.oLLfffffso.',
      '..otttttTo..',
      '...oooooo...',
    ],
    small: [
      '...ooo...',
      '..oRRro..',
      'o.orRrd.o',
      'oooooooyo',
      '.oLfffso.',
      '..ooooo..',
    ],
  },
  pavilion: {
    whole: [
      '.....oyo....',
      '...ooRroo...',
      '.ooRRrrddoo.',
      '..oooooooo.o',
      '...t.tt.t.oL',
      'o..t.tt.t.oL',
      'oLooooooooLo',
      '.oLLffffsso.',
      '..ottttTTo..',
      '...oooooo...',
    ],
    small: [
      '...oo....',
      '..oRro.oo',
      '.oRRrdooL',
      '..ot.toLo',
      'ooooooLo.',
      '.oLffso..',
      '..oooo...',
    ],
  },
  steam: {
    whole: [
      '...oo........',
      '...oto.......',
      '...oso.oooo..',
      '.ooosooLLso..',
      '.oLkkLkkLkso.',
      'ooooooooooooo',
      'oLLottttoffso',
      '.ofotTtTosso.',
      '..ooooooooo..',
    ],
    small: [
      '.o.......',
      '.s.oooo..',
      '.ooLkkso.',
      'ooottToso',
      'oLotTToso',
      '.ooooooo.',
    ],
  },
  raft: {
    whole: [
      '.oooooo......',
      'oRrrRrdo...o.',
      'oooooooo...o.',
      '.oLkkso..o.o.',
      'ooooooooooooo',
      'oLLoLLoLLoLso',
      'offoffoffofso',
      'ooooooooooooo',
    ],
    small: [
      '.oooo..o.',
      'oRrrdo.o.',
      '.oLkso.o.',
      'ooooooooo',
      'oLsLsLsLo',
      '.o.oo.oo.',
    ],
  },
  motor: {
    whole: [
      '......ooo....',
      '...oooooo....',
      '...oLLLLso...',
      '..oLkkLkkso..',
      'ooooooooooooo',
      'oLLLLLLLLLsso',
      '.otttttttTTo.',
      '..ooooooooo..',
    ],
    small: [
      '...ooo...',
      '..oLLso..',
      '..okkkoo.',
      'ooooooooo',
      'oLLLLLfso',
      '.ottttTo.',
      '..ooooo..',
    ],
  },
  gondola: {
    whole: [
      '...........oo',
      '..........oLo',
      'oo..oooo..oyo',
      'oLooRRrdo.oLo',
      '.oLokkkkooLso',
      '.oLLffffffso.',
      '..otttttTTo..',
      '...ooooooo...',
    ],
    small: [
      '.......oo',
      'o......oL',
      'oo.ooo.oy',
      'oLoRrdoLo',
      '.oLffffo.',
      '..otTTo..',
      '...ooo...',
    ],
  },
  pod: {
    whole: [
      '....oooo....',
      '..ookkkkoo..',
      '.okykkkkkko.',
      '.oooooooooo.',
      'oLLLLLfffsso',
      'oLyLLyffysso',
      '.ottttttTTo.',
      '..oooooooo..',
    ],
    small: [
      '...ooo...',
      '..okkko..',
      '.okkkkko.',
      'oLLLLffso',
      'oyLyLyfso',
      '.ottttTo.',
      '..ooooo..',
    ],
  },
};

/** A jetty: its planks, again and again, and its end, where that is in the south and in the north, and where one goes across the map to the east. `p` is a post in the water. */
export const JETTY_ROWS = {
  down: {
    planks: ['.oLLffo.', '.oLfffo.', '.osssso.'],
    south: ['ooLLffoo', 'oLooooLo', 'osooooso', 'op....po', 'op....po'],
    north: ['oo....oo', 'oLooooLo', 'osLLffso', 'opLfffpo'],
  },
  across: {
    planks: ['......', '......', 'oooooo', 'LLsLLs', 'LLsLLs', 'ffsffs', 'ffsffs', 'oooooo', '....p.', '....p.', '......'],
    end: ['oo', 'Lo', 'so', 'oo', 'L.', 'f.', 'oo', 'Lo', 'so', 'po', 'po'],
  },
} as const;
