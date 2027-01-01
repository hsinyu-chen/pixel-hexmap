import type { TilePicture } from '../tile-recipe.js';
import { LAMPLIGHT, RED_LANTERN } from './eastern-tiles.js';
import { drawn, pixelPicture } from './tile-parts.js';
import { BAMBOO_ROWS, FLOWERBED_ROWS, GARDEN_TREE_ROWS, gardenQuarter, plot, type Frame } from './villa-parts.js';

const WALLED: Frame = {
  top: '#6d7f8d', face: '#efe6d3', side: '#7d8e9c', pillar: '#a8402f', ground: '#96bb6c', dark: '#88ad60', light: '#a6c97c', way: '#d8cfb6',
  lane: ['#8f8570', '#bdb298', '#aca187'], marks: [5, '#d0c6ad'],
};

/** Letters of the houses: `r`, `l`, `t` and `d` tiles from light to dark, `w` and `v` walls with what light falls through them, `p` red posts, `k` doors, `c` the floor of a court. */
const HALL = { o: '#1e232b', r: '#a9b8c2', l: '#7d8e9c', t: '#566673', d: '#414e5a', w: '#f1e8d6', v: '#cfc2a8', p: '#a8402f', k: '#3a211c', c: '#d8cfb6' };
const LIT = { w: LAMPLIGHT };
/** A hall with a wing on either side of a court that is open to the gate. */
const THREE_WINGS = pixelPicture(HALL, [
  '...oooooooooooooo...',
  '..orrrrrrrlllllllo..',
  '.olltltltltltltltdo.',
  'oooooooooooooooooooo',
  'orlopwwpkkkkpwwpolto',
  'orloccccccccccccolto',
  'ortoccccccccccccotto',
  'orloccccccccccccolto',
  'ortoccccccccccccotto',
  'orloccccccccccccolto',
  'ortoccccccccccccotto',
  'orloccccccccccccolto',
  'ortoccccccccccccotto',
  'orloccccccccccccolto',
  'ooooccccccccccccoooo',
  'owvoccccccccccccovwo',
  'ooooccccccccccccoooo',
], LIT);
/** Four wings that shut the court in. */
const FOUR_WINGS = pixelPicture(HALL, [
  '...oooooooooooooo...',
  '..orrrrrrrlllllllo..',
  '.olltltltltltltltdo.',
  'oooooooooooooooooooo',
  'orlopwwpkkkkpwwpolto',
  'ortoccccccccccccotto',
  'orloccccccccccccolto',
  'ortoccccccccccccotto',
  'orloccccccccccccolto',
  'ortoccccccccccccotto',
  'orloccccccccccccolto',
  'oooooooooooooooooooo',
  'owvorrrrrrllllllovwo',
  'owvolltltltltltdovwo',
  'oooooooooooooooooooo',
  '...opwwpkkkkpwwpo...',
], LIT);
/** Two halls, one behind the other, each with a court before it. */
const TWO_COURTS = pixelPicture(HALL, [
  '...oooooooooooooo...',
  '..orrrrrrrlllllllo..',
  '.olltltltltltltltdo.',
  'oooooooooooooooooooo',
  '.owpwwpkkkkkkpwwpwo.',
  '.occcccccccccccccco.',
  '.occcccccccccccccco.',
  '.occcccccccccccccco.',
  '.oooooooooooooooooo.',
  '.oorrrrrrrlllllltoo.',
  'oolltltltltltltltdoo',
  'oooooooooooooooooooo',
  '.owpwwpkkkkkkpwwpwo.',
  '.occcccccccccccccco.',
  '.occcccccccccccccco.',
  '.occcccccccccccccco.',
  '.occcccccccccccccco.',
], LIT);
/** A hall and one wing, with the court in the corner and room for a garden on the other side. */
const TWO_WINGS = pixelPicture(HALL, [
  '..oooooooooooo..',
  '.orrrrrrllllllo.',
  'olltltltltltltdo',
  'oooooooooooooooo',
  'orlopwwpkkkpwwpo',
  'ortocccccccccccc',
  'orlocccccccccccc',
  'ortocccccccccccc',
  'orlocccccccccccc',
  'ortocccccccccccc',
  'orlocccccccccccc',
  'oooo............',
  'owvo............',
  'owvo............',
  'oooo............',
], LIT);
const GARDEN_HALL = pixelPicture(HALL, [
  '...ooooooooo....',
  '..orrrrlllllo...',
  'o.olltltltltdo.o',
  'oooooooooooooooo',
  '.olltltltltltdo.',
  'oltltltltltltldo',
  '.oooooooooooooo.',
  '..opwwpkkpwwpo..',
  '..opwwpkkpwwpo..',
  '..oooooccooooo..',
], LIT);

// What stands in a court: one thing each, with an outline and a colour that nothing else there has.
const BARK = { o: '#2a2018', t: '#7a5236' };
const GNARLED_PINE = pixelPicture({ ...BARK, l: '#6fae5c', m: '#3f7f48', d: '#2a5a38' }, ['...ooo....', '.oollmoo..', 'olllmmmdo.', '.ooottoooo', '...otoollm', '.ooottmmmd', 'ollmtoooo.', 'ommmdt....', '.oooott...']);
const PLUM = { ...BARK, l: '#ffe6ef', m: '#f58fb4', d: '#d0588a' };
const PLUM_TREE = pixelPicture(PLUM, ['..ooo.oo..', '.olmmolmo.', 'olmlmmmdmo', 'ommdolmmdo', '.odmmodmo.', 'olmotodoo.', '.oo.ott...', '....tt....', '...ottto..']);
const RED_MAPLE = pixelPicture({ ...BARK, l: '#ff9a50', m: '#e2482c', d: '#a82a24' }, ['...oooo...', '.oollmmoo.', 'olmlmmmmdo', 'ollmmlmmdo', 'ommmmmmddo', '.odmdddoo.', '..oototo..', '....tt....', '...ottto..']);
const CANES = { o: '#3f7a34', l: '#b6dc62', m: '#5c9a44' };
const BAMBOO = pixelPicture(CANES, BAMBOO_ROWS);
const ROCK = pixelPicture({ o: '#4a4a44', l: '#eceae0', m: '#a8a59a' }, ['.ooo.', 'ollmo', 'olmmo', 'ooooo']);
const TALL_STONES = pixelPicture({ o: '#3a3c40', l: '#f2f0e8', m: '#b4b2a8', d: '#7f7e78', g: '#7fae58' }, ['....oo....', '...olmo...', '..oolmo...', '.olollmoo.', '.omolmdlmo', 'oolmomdomo', 'olmmomddmo', 'gommgmddog', '.gg.gg.gg.']);
const RAKED_GRAVEL = pixelPicture({ s: '#f6f1e2', r: '#d6ccb2', o: '#3f4246', m: '#8d8f8c', g: '#6fa04e' }, ['srsrsrsrsrsr', 'sroosrsrsrsr', 'somgosrsrsrs', 'rommosroosrs', 'sroosromgosr', 'rsrsrsroosrs']);
const CARP_POND = pixelPicture({ s: '#9a9488', w: '#4f9cae', l: '#a8dce0', r: '#ff6a38', q: '#ffffff', g: '#5fa24e' }, ['.ssssssssss.', 'swwwlwwwwwws', 'swrrqwwwgggs', 'swwwwwwrqwgs', 'sglwwwwwwwws', '.ssssssssss.']);
const ARCHED_BRIDGE = pixelPicture({ s: '#9a9488', w: '#4f9cae', l: '#a8dce0', r: '#d8442c', d: '#842a20', g: '#5fa24e' }, ['.ssssssssss.', 'swwlwwwwwlws', 'sgwwrrrrwwws', 'swrrrddrrrws', 'rrrdwwwwdrrr', 'rdwwwlwwwwdr', 'swwwwwwwgggs', 'swlwwwwwwggs', '.ssssssssss.']);
const PAVILION = pixelPicture({ o: '#1e232b', y: '#ffd76a', g: '#4fa08c', h: '#2f7264', p: '#c8442f', c: '#efe6d0' }, ['....yy....', '...oggo...', '..oggghho.', 'o.oggghhoo', 'oogggghhoo', '.oooooooo.', '..pccccp..', '..pccccp..', '.oooooooo.']);
const WELL = pixelPicture({ o: '#2a2018', r: '#7d8e9c', p: '#a8402f', s: '#c9c2b0', w: '#3f8296' }, ['..oooo..', '.orrrro.', 'oooooooo', '.p....p.', '.p.oo.p.', '.ossoso.', 'osswwsso', '.osssso.', '..oooo..']);
const STONE_LANTERN = pixelPicture({ o: '#4a4a44', s: '#d8d4c8', y: '#ffb04a', g: '#4f8a48', h: '#8fc566' }, ['....oo....', '...osso...', '..osssso..', '...oyyo...', '...osso...', '.gh.os.gh.', 'ghhgosghhg', 'ggggssgggg'], { y: RED_LANTERN });
const TEA_TABLE = pixelPicture({ o: '#4a4038', s: '#efeadb', d: '#a8a294', g: '#4a8449', r: '#e0503c', b: '#b0603a' }, ['.rr......rr.', 'rggr....rggr', '.bb.oooo.bb.', '...osssso...', '.o.osssso.o.', '...oddddo...', '....oddo....', '.rr..oo..rr.', 'rggr.oo.rggr', '.bb......bb.']);
const SCREEN_WALL = pixelPicture({ o: '#1e232b', r: '#7d8e9c', w: '#f6f0e0', c: '#c8442f', y: '#ffd76a', s: '#a9a08a' }, ['oooooooooo', 'orrrrrrrro', '.owwccwwo.', '.owcyycwo.', '.osssssso.']);
const STREAM = pixelPicture({ w: '#4f9cae', l: '#a8dce0', s: '#b4b2a8', g: '#6fae5c' }, ['.sws..', '.slws.', '..swws', 'g..sws', 'gg.swl', '..swws', '.sllws', 'swws..', 'sws.gg', 'slws.g', '.swwls', '..swws', '...sws']);
const HEDGE_AND_LAMPS = pixelPicture({ g: '#4f8a48', h: '#8fc566', o: '#3a211c', r: '#ff6a48' }, ['.o............o.', 'oroghghghghghoro', '.o.gggggggggg.o.'], { r: RED_LANTERN });
const LOTUS_POND = pixelPicture({ s: '#9a9488', w: '#4f9cae', l: '#a8dce0', g: '#5fa24e', p: '#ff9cc0', q: '#ffffff' }, ['..ssssssss..', '.swwwwwwwws.', 'swgggwwlwwws', 'swgpgwwwgggs', 'swwqwwwwgpgs', 'swlwwwgggwws', '.swwwwgqgws.', '..ssssssss..']);
const PEONIES = pixelPicture({ g: '#4a8449', p: '#e8567c', w: '#fff0f4', y: '#ffd76a' }, FLOWERBED_ROWS);

const GATE = [[10, 4, 17]] as const;
const inCourt = (name: string, court: TilePicture, x: number, y: number) => plot(`three wings around ${name}`, WALLED, GATE, [THREE_WINGS, 2, 2], [court, x, y]);

/** Residences behind white walls: halls and wings around one court or two, each court with something else in it. */
export const EASTERN_VILLAS = gardenQuarter(WALLED, '#ffd0e0', [
  inCourt('a gnarled pine', GNARLED_PINE, 7, 7),
  inCourt('a blossoming plum', PLUM_TREE, 7, 7),
  inCourt('a pond with a bridge', ARCHED_BRIDGE, 6, 8),
  plot('four wings around raked gravel', WALLED, GATE, [FOUR_WINGS, 2, 3], [RAKED_GRAVEL, 6, 8]),
  plot('four wings around a carp pond', WALLED, GATE, [FOUR_WINGS, 2, 3], [CARP_POND, 6, 8]),
  plot('two courts with potted plants', WALLED, GATE, [TWO_COURTS, 2, 2], [HEDGE_AND_LAMPS, 4, 7], [SCREEN_WALL, 7, 14]),
  plot('two wings with a red maple', WALLED, [[9, 2, 12]], [TWO_WINGS, 1, 2], [RED_MAPLE, 10, 8], [PEONIES, 1, 17]),
  plot('two wings with tall stones', WALLED, [[8, 2, 12]], [TWO_WINGS, 1, 2], [TALL_STONES, 12, 8]),
  plot('two wings with a stream', WALLED, [[11, 2, 12]], [TWO_WINGS, 1, 2], [STREAM, 17, 5], [WELL, 7, 7]),
  plot('two wings with bamboo', WALLED, [[12, 2, 12]], [TWO_WINGS, 1, 2], [STONE_LANTERN, 4, 7], [BAMBOO, 15, 9], [ROCK, 12, 13]),
  plot('two wings with a tea table', WALLED, [[9, 2, 17]], [TWO_WINGS, 1, 2], [TEA_TABLE, 5, 7], [PEONIES, 15, 15]),
  plot('garden hall with a pavilion', WALLED, [[9, 2, 11]], [GARDEN_HALL, 1, 1], [PAVILION, 13, 9], [PEONIES, 1, 16]),
  plot('garden hall by a lotus pond', WALLED, [[17, 2, 12]], [GARDEN_HALL, 4, 2], [LOTUS_POND, 2, 11], [PEONIES, 15, 17]),
], [
  drawn('plum tree', 4, { ...PLUM, o: '#6a2f48' }, GARDEN_TREE_ROWS),
  drawn('garden tree', 5, { o: '#22462a', l: '#8fc566', m: '#5c9a4a', d: '#3b7438', t: '#4a2e26' }, GARDEN_TREE_ROWS),
  drawn('bamboo', 4, CANES, BAMBOO_ROWS.map(row => row.slice(0, 6))),
]);
