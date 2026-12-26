import { grouped, standing, type Places } from './place-parts.js';
import { LAMPLIGHT, STEAMPUNK_TILES } from './steampunk-tiles.js';
import { pixelPicture } from './tile-parts.js';

/** Windows, lighter at the top than at the bottom. */
export const PANES = { y: LAMPLIGHT, n: '#f0a83c' };
export const BRICK_HOUSE = standing(STEAMPUNK_TILES.town, 'brick house');

export const STEAMPUNK_TOWNS = {
  village: grouped([standing(STEAMPUNK_TILES.city, 'chimney'), 24, 0], [BRICK_HOUSE, 9, 0], [BRICK_HOUSE, 0, 9], [BRICK_HOUSE, 17, 10]),
  castle: pixelPicture({ o: '#24191a', w: '#a5a3b0', u: '#54525f', s: '#d8d2cc', t: '#aaa39c', v: '#7a7888', h: '#8e8894', l: '#6a6472', m: '#524d5a', d: '#3a3640', y: '#ffe08a', n: '#f0a83c', k: '#33211c', b: '#d8a24c', c: '#a87434', e: '#6e4a22', g: '#6a6876' }, [
    '.......................ss.......',
    '......................sst.......',
    '.....................sstt.......',
    '.............oooo.....tt........',
    '............ohhhho..ooso........',
    '...........olllmmmo.owuo........',
    '...........oddddddo.owuo........',
    '..........ollllmmmmoowuo........',
    '....b.....ollllmmmmoowuo...b....',
    '....b....oddddddddddowuo...b....',
    '...ooo..bbbbbbbbbbbbbbbb..ooo...',
    '..obbbo...owwwvvvvvuuouo.obbbo..',
    '.obbbbco..owowoooovuoouoobbbbco.',
    'obbbbcceo.owwoyyyyouuouobbbbcceo',
    'obbbcceeo.ouuoyyyyouuouobbbcceeo',
    'ooooooooo.owwonnnnouuooooooooooo',
    'ooooooooo.owwonnnnouuo.ooooooooo',
    'owwvvvvuoooooooooooooooowwvvvvuo',
    'bbbbbbbbbowowowovowouowbbbbbbbbb',
    'owwvvvvuoowooowooowooowowwvvvvuo',
    'ouuuuuuuowwwvvvvvvvvvuuouuuuuuuo',
    'ooooovvuobbbbbbbbbbbbbbowwvooooo',
    'ogggkvvuowwwvoooooovvuuowwvkgggo',
    'ooooovououuuokkkkkkouuuowovooooo',
    'owwvvvvuowwokkkkokkkouuowwvvvvuo',
    'ouuuuuuuowokkokkokkokououuuuuuuo',
    'owwvvvvuookkobooboocokoowwvvvvuo',
    'owwooovuookkkobbbccokkoowwooovuo',
    'owooyoouookkkobkkkcokkoowooyoouo',
    'owwonovuookoobbkkkceoooowwonovuo',
    'ouuooouuookkkockkkeokkoouuooouuo',
    'owwvvvvuookkkoccceeokkoowwvvvvuo',
    'owwvvvvuookkocooeooeokoowwvvvvuo',
    'owovvvouookkkokkokkokkoowovvvouo',
    'owwvvvvuoooooooooooooooowwvvvvuo',
    'ooooooooo..............ooooooooo',
  ], PANES),
} satisfies Places;
