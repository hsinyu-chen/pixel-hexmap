import { CANDLELIGHT, GOTHIC_TILES } from './gothic-tiles.js';
import { grouped, piece, standing, type Places } from './place-parts.js';
import { pixelPicture } from './tile-parts.js';

export const LIT_AT_NIGHT = { y: CANDLELIGHT.bright, n: CANDLELIGHT.dim };
export const GABLED_HOUSE = standing(GOTHIC_TILES.town, 'gabled house');
export const COTTAGE = standing(GOTHIC_TILES.town, 'cottage');

export const GOTHIC_TOWNS = {
  village: grouped([piece('bare_tree'), 14, 0], [GABLED_HOUSE, 4, 3], [COTTAGE, 0, 14], [GABLED_HOUSE, 16, 11]),
  castle: pixelPicture({ o: '#15121e', w: '#aeaabb', v: '#85819a', u: '#5f5b74', l: '#746c9a', m: '#575078', h: '#9d95c0', d: '#3c3656', r: '#a83048', q: '#6e1e34', y: '#ffe08a', n: '#f0a83c', k: '#1c1826', s: '#f0c45a', Y: '#ffe08a', N: '#f0a83c' }, [
    '...............oorrr............',
    '...............oorqqr...........',
    '...............ooqq.............',
    '...ss.........olmo.........ss...',
    '...oo........ohldmo........oo...',
    '...oo........ohlmmo........oo...',
    '...oo.......ohhlmmdo.......oo...',
    '...oo......ohhhlmdmmo......oo...',
    '...oo.....ohhhlldmmmdo.....oo...',
    '..olmo....ohhhllmmmdmo....olmo..',
    '..olmo...ohhhhllmmdmmmo...olmo..',
    '..olmo..oooooooooooooooo..olmo..',
    '.ohldmo...owwwvvvvvuuo...ohldmo.',
    '.ohlmmo...owwwvvvvvuuo...ohlmmo.',
    '.ohlmmo...owuuvoouuuuo...ohlmmo.',
    'ohhlmdmo..owwwoyyovuuo..ohhlmdmo',
    'oooooooo..owwwoyyovuuo..oooooooo',
    'owwvvvuo..owwwonnovuuo..owwvvvuo',
    'owwvvvuo..owwuonnouuuo..owwvvvuo',
    'owuoovuooooowooooooooo.oowuoovuo',
    'owoyyouoovvoovvooovvoouuowoYYouo',
    'owoyyouoooooooooooooooooowoYYouo',
    'owonnouowwwwvvvvvvvvvuuuowoNNouo',
    'owoooouowwwwvvvoovvvvuuuowoooouo',
    'owwvvvuowwwuuvokkovvvuuuowwvvvuo',
    'owwvvvuowwwwvukkukouvuuuowwvvvuo',
    'owwvvvuowwwooukkukkuouuuowwvvvuo',
    'owwoouuowwwokukkukkuouuuowwoouuo',
    'owoYYououwwouuuuuuuuouuuowoyyouo',
    'owoYYouowwwokukkukkuouuuowoyyouo',
    'owoNNouowwwokukkukkuouuuowonnouo',
    'ouoooouowwwokukkukkuouuuouoooouo',
    'owwvvvuouuwokukkukkuouuuowwvvvuo',
    'owwvvvuowwwokukkukkuouuuowwvvvuo',
    'owwvvvuoooooooooooooooooowwvvvuo',
    'oooooooo................oooooooo',
  ], LIT_AT_NIGHT),
} satisfies Places;
