import { grouped, standing, type Places } from './place-parts.js';
import { LIGHT, SPACE_TILES } from './space-tiles.js';
import { pixelPicture } from './tile-parts.js';

export const DOME = standing(SPACE_TILES.town, 'dome');

export const SPACE_TOWNS = {
  village: grouped([standing(SPACE_TILES.town, 'dish'), 21, 0], [DOME, 7, 2], [DOME, 0, 12], [DOME, 15, 13]),
  castle: pixelPicture({ o: '#1c2536', c: '#5fe0ee', q: '#ffffff', C: '#2f9fc4', l: '#e3eaf3', m: '#b9c5d6', d: '#8391a9', y: '#ffd76a', k: '#27324a', h: '#ff5a4a', w: '#3fc6d6' }, [
    '...............h................',
    '...............o................',
    '...............o................',
    '..............oooo..............',
    '............ooccccoo............',
    '...........oqccccccco...........',
    '...........occcccccco...........',
    'ho........occccccccCCo........oh',
    'ooo.......occcccccCCCo.......ooo',
    '.ollo....oooooooooooooo....ollo.',
    '..omo....oqlllllmmmmmdo....omo..',
    '....oo...owwwwwwwwwwwwo...oo....',
    '..ooqmoo.oqlllllmmmmmdo.ooqmoo..',
    '.oqqqmmmooqlllllmmmmmdooqqqmmmo.',
    '.oqqqmmmooqoooooooooodooqqqmmmo.',
    '.oqqqmmmooqoyyoyyoyyodooqqqmmmo.',
    '.oooooooooqoooooooooodooooooooo.',
    '..olmmmddooolooomooomoolllmmmo..',
    '.ollmmmddolololomolomoolllmmmdo.',
    '.wwwwwwwwoloooloooloooowwwwwwww.',
    '.ollmmmddommmmmmmmmmmmolllmmmdo.',
    'olllmmmddowwwwwwwwwwwwolllmmmddo',
    'olllmmmddommmoooooommmolllmmmddo',
    'ollooooddommokkkkkkommollooooddo',
    'olloyyoddomoooooooooomolloyyoddo',
    'ollooooddookoCCccCCokoollooooddo',
    'olllmmmddookoCCccCCokoolllmmmddo',
    'olllmmmddookoCCccCCokoolllmmmddo',
    'olllmmmddookoCCccCCokoolllmmmddo',
    'olllmmmddookoCCccCCokoolllmmmddo',
    'olllmmmddookoCCccCCokoolllmmmddo',
    'olllmmmddookoCCccCCokoolllmmmddo',
    'oooooooooooooooooooooooooooooooo',
  ], { y: LIGHT.window, c: LIGHT.strip, h: LIGHT.beacon }),
} satisfies Places;
