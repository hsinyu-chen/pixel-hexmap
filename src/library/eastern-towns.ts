import { EASTERN_TILES, LAMPLIGHT } from './eastern-tiles.js';
import { grouped, piece, standing, type Places } from './place-parts.js';
import { pixelPicture } from './tile-parts.js';

export const HOUSE = standing(EASTERN_TILES.town, 'house');

export const EASTERN_TOWNS = {
  village: grouped([piece('blossom_tree'), 19, 0], [HOUSE, 8, 4], [HOUSE, 0, 12], [HOUSE, 16, 13]),
  castle: pixelPicture({ o: '#1b2030', l: '#c4bfb4', d: '#6a665f', m: '#928d84', k: '#4a2a26', w: '#f6efdf', v: '#d8ccb4', h: '#8ea2bc', g: '#f0c65a', s: '#667a98', r: '#36445e', q: '#4f617e', y: '#4a2a26' }, [
    '..........g..........g..........',
    '..........ggoooooooogg..........',
    '..........oghhhhhhhhgo..........',
    '.........oohsrssrqqrhoo.........',
    '......ooohhssrssrqqrqhhooo......',
    '......oooorssrssrqqrqqoooo......',
    '..........oooooooooooo..........',
    '..........oowyywwyyvooo.........',
    '..........oooooooooooho.........',
    '.......o.orssrssrqqrqqro.o......',
    '....ooohohrssrssrqqrqqrhohooo...',
    '....oooohsrssrssrqqrqqrqhoooo...',
    '........ooooooooooooooooo.......',
    '........owkkwwwyywwvkkvo........',
    '.......oooooooooooooooooo.......',
    '......ohhhhhhhhhhhhhhhhhho......',
    '......orssrssrssrqqrqqrqqo......',
    '.....osrssrssrssrqqrqqrqqro.....',
    'oo.oohsrssrssrssrqqrqqrqqrhoo.oo',
    'ooohhssrssrssrssrqqrqqrqqrqhhooo',
    '..oorssrssrssrssrqqrqqrqqrqqoo..',
    '....oooooooooooooooooooooooo....',
    '.....owwyywwwkkwwwyyvvvkkvo.....',
    '.....owwyywwwkkwwwyyvvvkkvo.....',
    '.....owwwwwwwwwwwwwwvvvvvvo.....',
    '....oowwwwwwwwwwwwwwvvvvvvoo....',
    '....oooooooooooooooooooooooo....',
    '....oddddlddddldddddddddmddo....',
    '....ollllldloooooooommdmmmmo....',
    '...odllllldloggggggommdmmmmmo...',
    '...oddlddddlokkookkodmddddmdo...',
    '...ollldllllokkookkommmmmdmmo...',
    '..olllldllllokkookkommmmmdmmmo..',
    '..olddddldddokkookkodddmddddmo..',
    '..oldllllldlokkookkommdmmmmmdo..',
    '.oooooooooooooooooooooooooooooo.',
  ], { y: LAMPLIGHT }),
} satisfies Places;
