import { LAMPLIGHT, OASIS_TILES } from './oasis-tiles.js';
import { grouped, standing, type Places } from './place-parts.js';
import { pixelPicture } from './tile-parts.js';

export const CLAY_HOUSES = standing(OASIS_TILES.town, 'clay houses');
export const MARKET_TENT = standing(OASIS_TILES.town, 'market tent');

export const OASIS_TOWNS = {
  village: grouped([standing(OASIS_TILES.city, 'palm'), 17, 0], [standing(OASIS_TILES.city, 'domed house'), 8, 3], [CLAY_HOUSES, 0, 10], [MARKET_TENT, 15, 13]),
  castle: pixelPicture({ o: '#4f2f1c', w: '#fbe9c0', v: '#e6c88e', l: '#4cb4cc', m: '#2f8cac', d: '#1f6684', k: '#5a3420', b: '#a8713e', u: '#c49c60', h: '#ffd45a', K: '#5a3420' }, [
    '................h...............',
    '...............ooo..............',
    '..............olllo.............',
    '.............olllmmo............',
    '............olllmmmdo...........',
    '............ollmmmddo...........',
    '............ooooooooo...........',
    '............owwwwvvvo...........',
    '............owwwwvvvo...........',
    '............owwwwvvvo...........',
    'oooooooooo..owwwovvvo.oooooooooo',
    'owwowwowwo..owwoKovvo.owwowwowwo',
    'owvowvowvo..owwoKovvo.owvowvowvo',
    'oooooooooo..owwoKovvo.oooooooooo',
    'owwwwvvvuoo.ooooooovooowwwwvvvuo',
    'owwwwvvvuoo.owowowovowowwwwvvvuo',
    'owwwwvvvuoooowooowooowowwwwvvvuo',
    'owwwoovvuowwwwwwwwwvvvowwwoovvuo',
    'owwoKKovuowwwwwwwwwvvvowwoKKovuo',
    'owwoKKovuowwwooooooovvowwoKKovuo',
    'owwoKKovuowwobbbbbbbovowwoKKovuo',
    'owwoooovuowwooooooooovowwoooovuo',
    'owwwwvvvuowwookkkkkoovowwwwvvvuo',
    'ollllllllowwookkkkkoovollllllllo',
    'owwwwvvvuowwoohhhhhoovowwwwvvvuo',
    'owbbwvvvuowwookkkkkoovowbbwvvvuo',
    'owwwwvvvuowwookkkkkoovowwwwvvvuo',
    'owwwwvbbuowwookkkkkoovowwwwvbbuo',
    'owwwwvvvuowwookkkkkoovowwwwvvvuo',
    'owwwwvvvuoooooooooooooowwwwvvvuo',
    'oooooooooo............oooooooooo',
  ], { K: LAMPLIGHT }),
} satisfies Places;
