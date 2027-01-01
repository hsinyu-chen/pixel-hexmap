import { TERRAIN_KINDS, type HexMap, type TerrainKind, type WrittenRecipe } from 'pixel-hexmap';

/** The kind of terrain each letter of a map drawn with letters stands for. */
export const LETTERS: Readonly<Record<string, TerrainKind>> = {
  '~': 'sea', l: 'lake', r: 'river', b: 'beach', '.': 'grass', '"': 'farmland', o: 'garden', f: 'forest', h: 'hills', '^': 'mountain', '*': 'snow', s: 'swamp',
  d: 'desert', x: 'barren', '=': 'road', '-': 'track', B: 'bridge', F: 'ferry', q: 'square', T: 'town', c: 'city', C: 'structure', M: 'manor', v: 'villas', '#': 'wall', G: 'gate', '|': 'fence', g: 'graveyard', I: 'industry', R: 'ruins',
  ' ': 'void',
};

/** The map whose rows are `rows`, a letter a cell, with a look for every kind of terrain and those of `own`, by letters of their own. */
export function lettered(rows: readonly string[], own: Readonly<Record<string, WrittenRecipe | null>> = {}): HexMap & { readonly cells: readonly number[] } {
  const ownLetters = Object.keys(own);
  const lookOf = (letter: string) => (letter in own ? TERRAIN_KINDS.length + ownLetters.indexOf(letter) : TERRAIN_KINDS.indexOf(LETTERS[letter]));
  return { cols: rows[0].length, rows: rows.length, looks: [...TERRAIN_KINDS, ...Object.values(own)], cells: [...rows.join('')].map(lookOf) };
}

export const ISLAND = lettered([
  '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
  '~~~~~~~~~~~***~~~~~~~~~~~bbb~~~~~~~~',
  '~~~~~~~~~*******~~~~~~~bb.fbbb~~~~~~',
  '~~~~~~***^^^^****~~~~~b..ffff.bb~~~~',
  '~~~~b***^^^^^^^^*fffbb..fffRff.bb~~~',
  '~~~b.ff^^^^^^^^^^ffff...ffffff..b~~~',
  '~~b..fff^^h^^^^hhhff.....fff.cccb~~~',
  '~~b.fff.hhhrhhIh.ff..####...cccc.~~~',
  '~~bffff..hhr.h-......#ccc#..cccccb~~',
  '~~~bff...."r..-.....#cccc#..ccccccb~',
  '~~~~b.cc....r..-====G==Ccc#.cccccb~~',
  '~~~~bccc========....#c=cc#..cccccb~~',
  '~~~bcccc.....r.cc....#=cc#..ccccb~~~',
  '~~~bcccc....r.ccc....#G##...ccccb~~~',
  '~~b.cc..lllll.ccc.====="""..cccdb~~~',
  '~~bss..lllllllcc.=...."""".dddddb~~~',
  '~~bsss..lllll....=......ffddddddb~~~',
  '~~bb.ss...r......=....ffffdddxdb~~~~',
  '~~~bb.....rf...TT=T...fff.ddddb~~~~~',
  '~~~~~bb...rffb.TTTTb..bb~~bbbb~~~~~~',
  '~~~~~~~bbbrbb~~bTTb~~bb~~~~~~~~~~~~~',
  '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
]);

/** Where a house is a cell. */
export const VILLAGE = lettered([
  '~~bb..ffffff...-......ff',
  '~~b.."""fff...-....|||.f',
  '~~bb.""""f..oT.-T..|gg|.',
  '~~~b.."""...TT-oT.|ggg|.',
  '~~~~b...T.Too.-.T..|gg|.',
  '~~~bb..oT..TqqqT...|.|..',
  '~~~bb...----qqCq--.T....',
  '~~~b...-T.oTqqq..--T.o..',
  '~~bb...-..T.T-To...---..',
  '~~bb---..oT..-T...T..---',
  '~~b...""".oT.-...T.."""f',
  '~~bb.""""..T-..o...""""f',
  '~~~b."""....-.......""ff',
  '~~~bb..f...-.....f..."ff',
]);
