import type { StyleId } from '../styles.js';
import type { Paint } from './paint.js';
import { lit, toned, type Color, type RoomCanvas } from './room-canvas.js';

/** Something on a wall to smile about, with its upper left corner at `x` and the upper edge of the wall at `y`. */
export interface WallJoke {
  readonly width: number;
  readonly draw: (canvas: RoomCanvas, x: number, y: number, paint: Paint) => void;
}

/** Letters of 3 × 5 pixels, row by row. */
const LETTERS: Readonly<Record<string, string>> = {
  C: '####..#..#..###', F: '####..##.#..#..', G: '####..#.##.####', L: '#..#..#..#..###', M: '#.#####.##.##.#', O: '####.##.##.####', R: '##.#.###.#.##.#', T: '###.#..#..#..#.', Y: '#.##.#.#..#..#.',
  2: '###..#####..###', 4: '#.##.####..#..#', 8: '####.#####.####', 9: '####.####..####', 0: '####.##.##.####',
};

function write(canvas: RoomCanvas, x: number, y: number, text: string, color: Color): void {
  [...text].forEach((letter, i) => canvas.picture(x + i * 4, y, [0, 3, 6, 9, 12].map(from => LETTERS[letter].slice(from, from + 3)), { '#': color }));
}

/** A picture in a frame, `rows` of a letter for each pixel on a ground. */
function framed(edge: Color | null, fill: Color, rows: readonly string[], colors: Readonly<Record<string, Color>>): WallJoke {
  const [width, height] = [rows[0].length + 4, rows.length + 4];
  return {
    width,
    draw: (canvas, x, y, { trim }) => {
      const top = y + Math.max(1, Math.round((19 - height) / 2));
      canvas.plate(x, top, width, height, edge ?? trim);
      canvas.rect(x + 2, top + 2, width - 4, height - 4, fill);
      canvas.picture(x + 2, top + 2, rows, colors);
    },
  };
}

const plated = (text: string, fill: Color, color: Color): WallJoke => ({
  width: text.length * 4 + 5,
  draw: (canvas, x, y) => {
    canvas.plate(x, y + 5, text.length * 4 + 5, 11, fill);
    write(canvas, x + 3, y + 8, text, color);
  },
});

/** A round sign that forbids what is on it. */
function forbidden(rows: readonly string[], colors: Readonly<Record<string, Color>>): WallJoke {
  return {
    width: 15,
    draw: (canvas, x, y) => {
      canvas.disc(x + 7, y + 10, 7.6, 7.6, canvas.ink);
      canvas.disc(x + 7, y + 10, 6.8, 6.8, '#d0392f');
      canvas.disc(x + 7, y + 10, 5, 5, '#f6f1e6');
      canvas.picture(x + 7 - (rows[0].length >> 1), y + 10 - (rows.length >> 1), rows, colors);
      for (let at = -4; at <= 4; at++) canvas.rect(x + 7 + at, y + 10 + at, 2, 1, '#d0392f');
    },
  };
}

const SKIN = '#e2b48c';
const [BLACK, WHITE, RED, GOLD] = ['#1d1a1c', '#f6f1e6', '#d0392f', '#f2c744'];

/** A leg that will go on no more adventures. */
const KNEE = framed(null, '#e6d8b0', [
  '..hhhh.......',
  '...hhhh......',
  '....hhhh.....',
  '.....ssss..rr',
  '.....sskkkkkr',
  '....ssss..rr.',
  '...sss.......',
  '..sss........',
  '.bbb.........',
  '.bbbbb.......',
], { h: '#4a5f96', s: '#c98a5c', k: '#3a2618', r: RED, b: '#5a3b26' });

/** He says it very loudly. */
const SHOUT = framed(null, '#2f4258', [
  'w...........w..',
  'ww..mmmmm..ww..',
  '.wwwmmmmmwww...',
  '..wmmmmmmmw....',
  '...mkmmmkm....b',
  '...mekmkem..b.b',
  '...mmmkmmm.b.bb',
  '...hhkkkhh.b.bb',
  '...hhkkkhh..b.b',
  '....hhhhh.....b',
  '..ffhhhhhff....',
], { w: '#e8dfc8', m: '#8d98a3', k: BLACK, e: '#9fd0ff', h: '#a5622d', b: '#8fd4ff', f: '#6b4a30' });

/** Somebody stole it. Only the picture is left. */
const SWEET_ROLL = framed(null, '#7d93a8', [
  '....wwwww....',
  '..wwwwwwwww..',
  '.wwwwkkkwwww.',
  '.wwwwwwwwwww.',
  '.bwwbwwwbwwb.',
  '.bbwbbwbbwbb.',
  '.bdbbdbbdbbb.',
  '..bdbbdbbdb..',
  'ppppppppppppp',
], { w: '#fbf4ea', k: '#c9b28c', b: '#c98a4a', d: '#9a6230', p: '#dfe3e6' });

/** One of his swords is for people, the other for what is under their beds. */
const TWO_SWORDS = framed(null, '#55664c', [
  '..........g..g.',
  '...wwwww.ggggg.',
  '..wwwwwww.g..g.',
  '.wwwssswww.dd.d',
  '.wwsssssww..dd.',
  '.wwkksskkw..ddd',
  '.wwsysssyw...d.',
  '.wwssssssw.....',
  '.wwwsssswww....',
  '..wwwkkwww.....',
  '..wwwwwwww.....',
  '.kkkwwwwkkkkk..',
], { g: '#e3c25a', d: '#8a5a34', w: '#f1eee9', s: '#dcb694', y: '#f5a81f', k: '#2a2523' });

/** Somebody has work for a beginner. */
const QUEST: WallJoke = {
  width: 15,
  draw: (canvas, x, y) => {
    canvas.plate(x, y + 5, 11, 13, '#ecdcae');
    for (const [row, wide] of [[7, 7], [9, 5]]) canvas.rect(x + 2, y + row, wide, 1, '#9a8760');
    canvas.picture(x + 2, y + 12, ['.gg....', 'gggg..p', '.ggggp.'], { g: '#7b726c', p: '#c98a8a' });
    canvas.plate(x + 10, y + 1, 5, 9, GOLD);
    canvas.plate(x + 10, y + 10, 5, 5, GOLD);
  },
};

const SWORD_IN_STONE = framed(null, '#9fc3cf', [
  '.....t.....',
  '....ttt....',
  '.....t.....',
  '.....m.....',
  '.....m.....',
  '...ggmgg...',
  '..ggggggg..',
  '.ggggggggg.',
  'nnnnnnnnnnn',
], { t: '#d9a52e', m: '#e9eef2', g: '#8c8a86', n: '#5f8f4a' });

/** A wall that somebody has practised on. */
const PALM: WallJoke = {
  width: 14,
  draw: (canvas, x, y) => {
    canvas.picture(x, y + 3, [
      '....#.#.......',
      '....#.#.#.....',
      '..#.#.#.#.....',
      '..#.#.#.#.....',
      '..#.#.#.#..#..',
      '..#######.##..',
      '..##########..',
      '..#########...',
      '..########....',
      '...#######....',
      '...######.....',
    ], { '#': '#8f8673' });
    for (const [at, row] of [[0, 2], [1, 3], [13, 4], [12, 5], [1, 13], [0, 14], [11, 14], [12, 15], [13, 15]]) canvas.dot(x + at, y + row, '#6e6656');
  },
};

const LUCKY_CAT = framed('#b23c34', GOLD, [
  '.w...w..ww.',
  '.ww.ww..ww.',
  '.wwwww..ww.',
  '.wkwkw..ww.',
  '.wwpww.www.',
  '..rrrrrww..',
  '.wwgwwww...',
  '.wwwwwww...',
  '.ww.www....',
], { w: WHITE, k: BLACK, p: '#e39aa4', r: RED, g: '#d9a52e' });

/** A page of a manual that is looked for everywhere. */
const MANUAL: WallJoke = {
  width: 14,
  draw: (canvas, x, y, { linen, wood }) => {
    canvas.plate(x + 1, y + 3, 12, 15, linen, toned(wood, 0.8));
    for (const row of [2, 17]) canvas.rect(x, y + row, 14, 2, toned(wood, 0.7));
    canvas.picture(x + 3, y + 6, [
      '.kk.....',
      '.kk...k.',
      '..k..k..',
      'kkkkk...',
      '..k.....',
      '..kk....',
      '..k.k...',
      '.k...k..',
      'k.......',
    ], { k: '#33302c' });
  },
};

const NO_FLYING_SWORDS = forbidden([
  '......kkk',
  '.....kkkk',
  '....kkkk.',
  'g..kkkk..',
  'ggkkkk...',
  '.ggkk....',
  '.gggg....',
  'gg..gg...',
], { k: '#3f566b', g: '#8a5f1e' });

/** Its owner tried to rise to a higher heaven. */
const STRUCK = framed('#3a3633', '#5d5751', [
  '......zz...',
  '.....zz....',
  '....zzzz...',
  '......z....',
  '.....z.....',
  '....kkk....',
  '...kkkkk...',
  '..k.kkk.k..',
  '....k.k....',
], { z: '#fff3a0', k: '#1f1b1a' });

/** He has not been sober for years, and flies better than anybody. */
const SWORD_RIDER: WallJoke = {
  width: 14,
  draw: (canvas, x, y, { linen, wood }) => {
    canvas.plate(x + 1, y + 3, 12, 15, linen, toned(wood, 0.8));
    for (const row of [2, 17]) canvas.rect(x, y + row, 14, 2, toned(wood, 0.7));
    canvas.picture(x + 2, y + 5, [
      '.oo..kk...',
      '.oo..ss...',
      '..oswwww..',
      '.oo.wwww..',
      '.oo..www..',
      '.....w.w..',
      'ggmmmmmmmm',
      '..........',
      '.cccc.....',
      'cccccccc..',
    ], { k: '#33302c', o: '#b8702a', s: SKIN, w: '#6f8fce', g: '#b98a2e', m: '#8fa8b4', c: '#b9d8dc' });
  },
};

/** Whoever fought here long enough needed nothing else for the rest of the way. It is not the hill that you think of. */
const FIRST_HILL: WallJoke = {
  width: 31,
  draw: (canvas, x, y) => {
    canvas.plate(x, y + 4, 31, 13, '#3d2a22', '#b98a2e');
    canvas.picture(x + 3, y + 7, [
      '..#.....#######..#....#..',
      '######..#..#..#..#..#####',
      '..#..#..#######.###.#.#..',
      '..#..#..#..#..#..#..#####',
      '.#...#..#######..#..##.#.',
      '.#...#.....#.....##.#.#..',
      '#....##.#######.#..#.#.##',
    ], { '#': '#f0cf6a' });
  },
};

/** What goes in comes out as something else. */
const DEMON_POT = framed(null, '#f0ead6', [
  '.vvvv........',
  'vkvvkv.......',
  'vvvvvvv......',
  '.vwwvvvv.....',
  '...vvvvvv....',
  '......vvgg...',
  '.......gggg..',
  '......gttttg.',
  '.....gggggggg',
  '.....gttttttg',
  '......gggggg.',
  '.......gggg..',
  '......gg..gg.',
], { v: '#8a6fc0', k: BLACK, w: WHITE, g: '#8a6a2c', t: '#5f9a7c' });

const GENIE = framed(null, '#241f4d', [
  '....ccccc....',
  '...cwkcwkc...',
  '...ccccccc...',
  '....ckkkc....',
  '.....ccc.....',
  '......cc.....',
  '.......c.....',
  'g...ggggg..gg',
  'gg.ggggggggg.',
  '..ggggggggg..',
  '....ggggg....',
], { c: '#6fb8ea', w: WHITE, k: '#1a1733', g: '#f0b93c' });

const FLYING_CARPET = framed(null, '#8ecbe2', [
  '.ww........',
  'wwww....ww.',
  '.....k..www',
  '....sss....',
  '...rrrrr...',
  'gg......gg.',
  '.grrgrrgrg.',
  '..g..g..g..',
  '...........',
], { w: WHITE, k: '#3a4f8a', s: SKIN, r: RED, g: '#e0a93a' });

/** One of them is not for oil. */
const FORTY_JARS = framed(null, '#3a2f52', [
  '...bb.....bb...',
  '..bbbb...bbbb..',
  '..kyky...kkkk..',
  '.jjjjjj.jjjjjj.',
  '.jjjjjj.jjjjjj.',
  '.jrrrrj.jrrrrj.',
  '.jjjjjj.jjjjjj.',
  '..jjjj...jjjj..',
  'nnnnnnnnnnnnnnn',
], { b: '#c98a4a', k: BLACK, y: '#ffe27a', j: '#b8683a', r: '#e8c68a', n: '#d9a860' });

/** As fast as it has to go. */
const SPEED: WallJoke = {
  width: 15,
  draw: (canvas, x, y, { trim }) => {
    canvas.disc(x + 7, y + 10, 7.6, 7.6, canvas.ink);
    canvas.disc(x + 7, y + 10, 6.8, 6.8, trim);
    canvas.disc(x + 7, y + 10, 5.4, 5.4, '#171412');
    write(canvas, x + 4, y + 8, '88', lit('#ff5a36'));
    canvas.glow(x + 7, y + 10, 9, '#ff5a36', 0.14);
  },
};

const GENTLEMAN = framed(null, '#5d6f63', [
  '...kkkkk...',
  '...kkkkk...',
  '...krrrk...',
  '..kkkkkkk..',
  '...ppppp...',
  '...pwpgg...',
  '...pppgwg..',
  '..pppppgg..',
  '.p.p.p.p.p.',
  'p.p..p..p.p',
], { k: BLACK, r: RED, p: '#b0658f', w: WHITE, g: GOLD });

/** The moon has been hit by visitors. */
const MOON = framed(null, '#20243c', [
  '...mmmmm...',
  '..mmmmmmm..',
  '.mmkmmbbbb.',
  '.mmmmbbbbbb',
  '.mmmmmbbbb.',
  '.mmmommmmm.',
  '.mmkkkkmmm.',
  '..mmmmmmm..',
  '...mmmmm...',
], { m: '#efe6c4', k: '#5a5340', o: '#c9bd94', b: '#9a7a3c' });

const WANTED_CACTUS: WallJoke = {
  width: 13,
  draw: (canvas, x, y) => {
    canvas.plate(x, y + 2, 13, 17, '#e8d3a0');
    canvas.rect(x + 2, y + 4, 9, 2, '#6b4a2a');
    canvas.picture(x + 2, y + 7, [
      '...bbb...',
      '.bbbbbbb.',
      '...ggg...',
      '.g.kgk.g.',
      '.g.ggg.g.',
      '.ggrrrgg.',
      '...ggg...',
    ], { b: '#6b4226', g: '#4f8f4a', k: BLACK, r: RED });
    canvas.rect(x + 3, y + 16, 7, 1, '#6b4a2a');
  },
};

const SNAKE_IN_BOOT = framed('#6b4226', '#e0b878', [
  '..gg.......',
  '.gkgg......',
  'r..gg......',
  '..bbbb.....',
  '..bbbb.....',
  '..byyb.....',
  '..bbbbbb...',
  '..bbbbbbbb.',
  '..kk...kkk.',
], { g: '#4f9a4a', k: BLACK, r: RED, b: '#8a4a26', y: GOLD });

const SHOWDOWN = framed('#6b4226', '#f29a3c', [
  '....yyyy...',
  '...yyyyyy..',
  '..yyyyyyyy.',
  '.k.......k.',
  'kkk.....kkk',
  '.k.......k.',
  '.kk.....kk.',
  'k.k.....k.k',
  'nnnnnnnnnnn',
], { y: '#ffe08a', k: BLACK, n: '#8a4a26' });

const HANG_ON = framed('#f0ede4', '#9cc7dc', [
  'bbbbbbbbbbb',
  '..o....o...',
  '..o.oo.o...',
  '..oooooo...',
  '...okkoo...',
  '...oooo....',
  '...oooo....',
  '...oooo....',
  '...o..o.o..',
  '...o..ooo..',
], { b: '#6b4226', o: '#e29a4a', k: BLACK });

/** Nobody knows how it is until somebody looks. */
const CAT_IN_BOX = framed('#f0ede4', '#d9e2e6', [
  '....o...o....',
  '....oo.oo....',
  '....ooooo....',
  '....okoko....',
  '....oopoo....',
  'bbbbbbbbbbbbb',
  'bccccccccccob',
  'bcccccccccoob',
  'bccccwwcccccb',
  'bcccccccccccb',
  'bbbbbbbbbbbbb',
], { o: '#e29a4a', k: BLACK, p: '#f3d9bd', b: '#8a6238', c: '#c99a5f', w: WHITE });

const NOT_FOUND: WallJoke = {
  width: 17,
  draw: (canvas, x, y) => {
    canvas.plate(x, y + 4, 17, 12, '#c9ced2');
    canvas.rect(x + 2, y + 6, 13, 8, WHITE);
    write(canvas, x + 3, y + 8, '404', '#6b7f95');
  },
};

/** She would rather be somewhere else, a long way up. */
const WHITE_HAIR: WallJoke = {
  width: 21,
  draw: (canvas, x, y) => {
    canvas.plate(x, y + 1, 21, 19, '#1b1740', '#ff4fa3');
    for (const [at, row] of [[2, 4], [18, 3], [3, 9], [18, 10]]) canvas.dot(x + at, y + row, WHITE);
    canvas.disc(x + 14, y + 7, 5, 5, '#f4ecc9');
    canvas.picture(x + 4, y + 2, [
      '...WWWWWWW...',
      '..WWWWWWWWW..',
      '.WWWWWWWWWWW.',
      '.WWWssWsssWW.',
      '.WWsssssssWW.',
      '.WWsesssesWW.',
      '.wWsssssssWw.',
      '.pWwssrsswWp.',
      '..pw.sss.wp..',
      '...kkksskkk..',
      '..kkkkkkkkkk.',
    ], { W: '#f6f4ff', w: '#c4bde0', s: '#f3cbb4', e: '#8a3fd0', r: '#d9607a', p: '#ff9ad0', k: '#4a4468' });
    canvas.rect(x + 1, y + 13, 19, 6, BLACK);
    write(canvas, x + 3, y + 13, 'LOCY', lit('#ff6fb8'));
  },
};

/** Somebody in a yellow jacket, whose letter is not the one that one expects. */
const yellowJacket = (rows: readonly string[], hair: Color): WallJoke => ({
  width: 25,
  draw: (canvas, x, y) => {
    canvas.plate(x, y + 3, 25, 15, '#1d8fa6');
    canvas.rect(x + 1, y + 10, 23, 1, '#35c6d8');
    canvas.picture(x + 2, y + 6, rows, { h: hair, s: '#d9a07c', e: BLACK, r: '#a8503f', y: '#f7e32c', k: BLACK });
    const letter = ['#####.', '##..##', '##..##', '#####.', '##..##', '##..##', '#####.'];
    canvas.picture(x + 17, y + 7, letter, { '#': '#d0392f' });
    canvas.picture(x + 16, y + 7, letter, { '#': '#f7e32c' });
  },
});
const YELLOW_MAN = yellowJacket([
  '...hhhhhhh...',
  '..hhhhhhhhh..',
  '..hhhhhhhhs..',
  '..hsssssssh..',
  '..ssessesss..',
  '..sssssssss..',
  '...sssssss...',
  '...ssrrrss...',
  '.yy.sssss.yy.',
  'yyyyysssyyyyy',
  'yyyyykkkyyyyy',
], '#33241e');
const YELLOW_WOMAN = yellowJacket([
  '...hhhhhhh...',
  '..hhhhhhhhh..',
  '.hhhhhhhhhhh.',
  '.hhssshhsshh.',
  '.hhssssssshh.',
  '.hhsesssess..',
  '.hhssssssss..',
  '..hhssrsss...',
  '.yy.hsss..yy.',
  'yyyyyksskyyyy',
  'yyyyykkkkyyyy',
], '#a8283a');

/** What somebody made of metal dreams of. */
const ELECTRIC_SHEEP: WallJoke = {
  width: 21,
  draw: (canvas, x, y) => {
    canvas.plate(x, y + 2, 21, 17, '#15101f');
    canvas.picture(x + 2, y + 4, [
      '....cc.cc.cc.....',
      '...c..c..c..c....',
      '..c.....y....cpp.',
      '...c...yy...cpppp',
      '..c...yyyy..cpkpp',
      '...c...yy...cpppp',
      '..c....y.....cpp.',
      '...c..c..c..c....',
      '....cc.cc.cc.....',
      '....p.p...p.p....',
      '....p.p...p.p....',
    ], { c: lit('#5cf0ff'), y: lit('#f5e62e'), p: lit('#ff4fa3'), k: WHITE });
    canvas.glow(x + 10, y + 10, 13, '#5cf0ff', 0.12);
  },
};

/** It is afraid that it cannot do that. */
const RED_EYE: WallJoke = {
  width: 11,
  draw: (canvas, x, y) => {
    canvas.plate(x, y + 2, 11, 17, '#2a2f36', '#8f99a3');
    canvas.disc(x + 5, y + 8, 4, 4, '#0c0c10');
    canvas.disc(x + 5, y + 8, 2.6, 2.6, lit('#c9251c'));
    canvas.dot(x + 5, y + 8, lit('#ffd36a'));
    for (const row of [14, 16]) canvas.rect(x + 2, y + row, 7, 1, '#59636e');
    canvas.glow(x + 5, y + 8, 7, '#ff3a2a', 0.18);
  },
};

const ANSWER = plated('42', '#0f2c22', lit('#6cf08a'));

/** Whoever wore it did not come back. */
const RED_SHIRT: WallJoke = {
  width: 15,
  draw: (canvas, x, y) => {
    canvas.rect(x + 7, y + 2, 1, 3, '#aeb8c0');
    canvas.picture(x, y + 4, [
      '....kkkkkkk....',
      '..kkrrkkkrrkk..',
      '.krrrrrkrrrrrk.',
      'krrkrrrrrrgkrrk',
      'krrkrrrrrrrkrrk',
      '.kkkrrrbbrrkkk.',
      '...krrbkkbrk...',
      '...krrrbbrrk...',
      '...krrrrrrrk...',
      '...kkkkkkkkk...',
    ], { k: BLACK, r: '#cf2f2b', g: GOLD, b: '#5a2018' });
  },
};

/** The best that grows here. */
const POTATO = framed(null, '#c9683c', [
  '....gg.gg..',
  '.....gg....',
  '.....g.....',
  '...pppppp..',
  '..ppkppkpp.',
  '..pppppppp.',
  '..ppkkkkpp.',
  '...pppppp..',
  'nnnnnnnnnnn',
], { g: '#6fbf4a', p: '#d9ab62', k: '#5a3b26', n: '#7a3320' });

const COW_ABDUCTED = framed('#8f99a3', '#1b2746', [
  '....ccc....',
  '..mmmmmmm..',
  '.mymymymym.',
  '....bbb....',
  '...bbbbb...',
  '...wkww....',
  '..bwwwwk...',
  '..bwbbwbb..',
  'nnnnnnnnnnn',
], { c: '#8fe3f0', m: '#aeb8c0', y: GOLD, b: '#5f6f6a', w: WHITE, k: BLACK, n: '#2f5a34' });

/** How long it takes them to send a ship. */
const DAYS: WallJoke = {
  width: 23,
  draw: (canvas, x, y) => {
    for (const [group, count] of [4, 4, 2].entries()) {
      const left = x + 1 + group * 9;
      for (let at = 0; at < count; at++) canvas.rect(left + at * 2, y + 6, 1, 8, '#6f665c');
      if (count === 4) for (let at = -1; at < 8; at++) canvas.dot(left + at, y + 12 - Math.round(at * 0.6), '#6f665c');
    }
  },
};

/** He says well played, whatever has happened to the world. */
const GG_BOY: WallJoke = {
  width: 18,
  draw: (canvas, x, y) => {
    canvas.plate(x, y + 1, 18, 18, '#3f7f86');
    canvas.picture(x + 2, y + 3, [
      '....hhhh......',
      '...hhhhhh.....',
      '..hyyhyyh.ss..',
      '..hyyhyyh.ss..',
      '...hkkkh.sssss',
      '....kkk..sssss',
      '..wwwwwwwwsss.',
      '..w.www.......',
    ], { h: '#8a7a52', y: '#f3e27a', k: '#2b2b28', s: SKIN, w: '#e8e0c4' });
    write(canvas, x + 6, y + 13, 'GG', '#f3e27a');
  },
};

/** What he wears on his arm, when it does not hang on its hook: it knows how he is, where he is and what he carries. */
const ARM_COMPUTER: WallJoke = {
  width: 25,
  draw: (canvas, x, y) => {
    const [shell, strap, green] = ['#7d8060', '#5a3f2b', lit('#6dff8a')];
    canvas.rect(x + 9, y + 1, 1, 2, '#c9ced2');
    for (const [row, high] of [[2, 3], [17, 3]]) canvas.plate(x + 4, y + row, 12, high, strap);
    canvas.plate(x, y + 4, 25, 14, shell);
    canvas.rect(x + 1, y + 5, 23, 1, toned(shell, 1.3));
    canvas.rect(x + 1, y + 16, 23, 1, toned(shell, 0.65));
    canvas.plate(x + 2, y + 6, 16, 10, lit('#12351d', 0.5));
    write(canvas, x + 4, y + 7, 'GG', green);
    for (const [row, long] of [[13, 7], [14, 4]]) canvas.rect(x + 4, y + row, long, 1, lit('#3fae5a'));
    canvas.picture(x + 12, y + 7, ['.##..', '.##.#', '####.', '.##..', '.##..', '#..#.', '#..#.'], { '#': green });
    canvas.disc(x + 21, y + 8, 2, 2, canvas.ink);
    canvas.disc(x + 21, y + 8, 1, 1, lit('#ff6a3a'));
    for (const row of [11, 13]) canvas.rect(x + 19, y + row, 4, 1, toned(shell, 0.5));
    canvas.glow(x + 10, y + 11, 12, '#6dff8a', 0.12);
  },
};

/** Here it is worth more than gold. */
const BOTTLE_CAP: WallJoke = {
  width: 17,
  draw: (canvas, x, y) => {
    canvas.plate(x, y + 2, 17, 17, '#a8853c');
    canvas.rect(x + 2, y + 4, 13, 13, '#5a3038');
    for (let i = 0; i < 8; i++) canvas.disc(x + 8 + [5, 3, 0, -3, -5, -3, 0, 3][i], y + 10 + [0, 3, 5, 3, 0, -3, -5, -3][i], 1, 1, '#c9ced2');
    canvas.disc(x + 8, y + 10, 4.6, 4.6, '#dfe3e6');
    canvas.disc(x + 8, y + 10, 3.2, 3.2, '#c33a30');
    canvas.rect(x + 6, y + 10, 5, 1, WHITE);
  },
};

/** The safest place when it gets loud. */
const FRIDGE = framed(null, '#e88a3c', [
  '.......kk......',
  '..ccc.kkkk.....',
  '.ccccc.www.....',
  '.ccccccwwgw....',
  '..ccc..wwww....',
  '...o...wwgw....',
  '...o...wwww....',
  '..ooo...ww...d.',
  '.nnnnn..d..d...',
  'nnnnnnnnnnnnnnn',
], { c: '#f7d98a', o: '#c9522f', k: '#4a2c1c', w: '#eef2f4', g: '#8f99a3', d: '#ffe9b0', n: '#6a4a34' });

/** Their eyes go after who walks by. */
const ANCESTOR: WallJoke = {
  width: 15,
  draw: (canvas, x, y, paint) => {
    framed(null, '#2c2533', [
      '...kkkkk...',
      '..kkkkkkk..',
      '..kssssskk.',
      '..kesssek..',
      '..ksssssk..',
      '...sskss...',
      '....sss....',
      '..rrwwwrr..',
      '.rrrrwrrrr.',
    ], { k: '#15121a', s: '#b9b0b4', e: lit('#ff3a2a'), w: WHITE, r: '#6a1f33' }).draw(canvas, x, y, paint);
    for (const at of [5, 9]) canvas.glow(x + at, y + 8, 3, '#ff3a2a', 0.3);
  },
};

const NO_GARLIC = forbidden([
  '...g...',
  '...g...',
  '..www..',
  '.wwwww.',
  'wwpwpww',
  'wwpwpww',
  '.wwwww.',
], { g: '#7a9a4a', w: '#d9cfe0', p: '#a58ab4' });

/** It hangs as its owner likes it. */
const BAT = framed(null, '#4a3a5f', [
  '....bbb....',
  '....bbb....',
  'b..bbbbb..b',
  'bbbbbbbbbbb',
  'bbbbbbbbbbb',
  'bb.bbbbb.bb',
  'b..kybyk..b',
  '....bbb....',
  '....b.b....',
], { b: BLACK, y: GOLD, k: BLACK });

/** What they tell each other of at night. */
const SNOWMAN = framed(null, '#8fc7e6', [
  '....kkk....',
  '...kkkkk...',
  '....www....',
  '...wkwkw...',
  '....woo....',
  '.b.wwwww.b.',
  '..bwwkwwb..',
  '..wwwwwww..',
  '..wwwkwww..',
  'wwwwwwwwwww',
], { k: BLACK, w: '#fdfdff', o: '#f08a2c', b: '#6b4226' });

/** A plate that somebody has hung the wrong way up. */
const UPSIDE_DOWN = plated('999', '#2a1516', lit('#ff7a2a'));

const OF_THE_MONTH = framed(null, '#e9c46a', [
  'w.........w',
  'ww.rrrrr.ww',
  '.wrrrrrrrw.',
  '..rkrrrkr..',
  '..rrrrrrr..',
  '..rwkwkwr..',
  '..rrwwwrr..',
  '...rrrrr...',
  '..kkkwkkk..',
], { w: WHITE, r: '#c93a2a', k: BLACK });

/** Without it nobody here would believe in anything. */
const HOLY_COFFEE: WallJoke = {
  width: 19,
  draw: (canvas, x, y, { trim }) => {
    canvas.plate(x, y + 1, 19, 18, trim);
    canvas.rect(x + 2, y + 3, 15, 14, '#26304d');
    canvas.picture(x + 3, y + 4, [
      '...yyyyy.....',
      '..y.....y....',
      '...yyyyy.....',
      '.............',
      '.wwwwwwwww...',
      '.wkkkkkkkwww.',
      '.wwwwwwwww.w.',
      '.wwwrrrwww.w.',
      '.wwwwrwwwwww.',
      '..wwwwwww....',
      'yyyyyyyyyyyyy',
    ], { y: '#ffdf6b', w: WHITE, k: '#5a3520', r: RED });
    canvas.glow(x + 8, y + 6, 8, '#ffdf6b', 0.18);
  },
};

/** The sign that everything begins with. */
const SWITCH_WINDOW: WallJoke = {
  width: 15,
  draw: (canvas, x, y) => {
    canvas.disc(x + 7, y + 10, 7.6, 7.6, canvas.ink);
    for (let row = -6; row <= 6; row++) for (let at = -6; at <= 6; at++) if (row * row + at * at < 44) canvas.dot(x + 7 + at, y + 10 + row, (at > 0) === (row > 0) ? '#a8442f' : '#c9852f');
    for (const [at, row] of [[-3, -2], [-4, -1], [-4, 0], [-4, 1], [-3, 2], [-2, 3], [-1, 4], [0, 4], [1, 4], [2, 3], [3, 2], [4, 1], [4, 0], [4, -1], [3, -2]]) canvas.rect(x + 7 + at, y + 10 + row, 1, 1, lit('#fff3c4'));
    canvas.rect(x + 7, y + 5, 1, 5, lit('#fff3c4'));
    canvas.glow(x + 7, y + 10, 10, '#ffb04a', 0.14);
  },
};

/** The first and only commandment. */
const READ_THE_MANUAL = plated('RTFM', '#8c7438', '#2b2112');

/** What is hidden on the walls of each style. They are only pictures and plates: nothing that could be taken for somebody in the room. */
export const JOKES: Readonly<Record<StyleId, readonly WallJoke[]>> = {
  medieval: [KNEE, SHOUT, SWEET_ROLL, TWO_SWORDS, QUEST, SWORD_IN_STONE],
  eastern: [PALM, LUCKY_CAT, MANUAL],
  xianxia: [NO_FLYING_SWORDS, STRUCK, SWORD_RIDER, FIRST_HILL, DEMON_POT],
  oasis: [GENIE, FLYING_CARPET, FORTY_JARS],
  steampunk: [SPEED, GENTLEMAN, MOON],
  western: [WANTED_CACTUS, SNAKE_IN_BOOT, SHOWDOWN],
  modern: [HANG_ON, NOT_FOUND, CAT_IN_BOX],
  cyberpunk: [WHITE_HAIR, YELLOW_MAN, YELLOW_WOMAN, ELECTRIC_SHEEP],
  space: [RED_EYE, ANSWER, RED_SHIRT],
  colony: [POTATO, COW_ABDUCTED, DAYS],
  wasteland: [ARM_COMPUTER, GG_BOY, BOTTLE_CAP, FRIDGE],
  gothic: [ANCESTOR, NO_GARLIC, BAT],
  infernal: [SNOWMAN, UPSIDE_DOWN, OF_THE_MONTH],
  ironfaith: [HOLY_COFFEE, SWITCH_WINDOW, READ_THE_MANUAL],
};
