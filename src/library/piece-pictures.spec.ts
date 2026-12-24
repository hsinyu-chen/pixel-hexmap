import { describe, expect, it } from 'vitest';
import { TILE_PIECES, type TilePiece } from '../tile-pieces.js';
import { lightness, rgbOf } from '../tile-pixels.js';
import { hashOf } from '../testing/picture-compare.js';
import { pieceProp } from './piece-pictures.js';
import { PIECE_PICTURES } from './pieces.js';

/** The hash of the colours of each picture, row by row: recipes written elsewhere name the piece. */
const PICTURES: Readonly<Record<TilePiece, string>> = {
  tree: '9f3f76e4', pine: '0fa461bc', blossom_tree: 'f258aeec', bare_tree: 'c26ecfdf', twisted_tree: '894f1e0d',
  fallen_trunk: '746a0f5a', bamboo: '72688fa1', bush: '25326ca9', tuft: '169e43b3', reeds: 'd8aa604b',
  flowers: '470e3f8e', crops: '5f2ce880', cactus: 'cd261494', lotus: 'ef7873bf', mushrooms: 'e9591035',
  umbrella_tree: '9544531d', bulb_tree: '7cdba424', spore_pod: 'f18c5c61', rock: 'aff2a1f3', boulder: 'ae4524b8',
  standing_rock: '71978f8a', drifting_rock: 'c0a9899f', crater: '15e49b69', crystals: '4827ca42', leaning_crystals: 'b8709d4e',
  skull: 'e8a2ff60', horned_skull: 'e728213d', standing_stones: 'b3746757', broken_column: '89c7f721', broken_wall: 'fe2123ed',
  rubble: '489a504c', graves: '3bc3a983', lantern: '17a76fbb', house: 'd6f0fc3a', tower: '06adecc9',
  hut: '976c58a3', dome: '6aad1be5', barrel: 'd37229cc', jars: 'd85b541b', burning_drum: '2c7eef71',
  gear: '923ecaa3', pipes: 'e2aea2ab', tanks: '80316074', console: '09e6decc', hatch: 'be535344',
  scrap: 'f74cc1e0', reactor: '196baabc',
};

const COLORS = ['#000000', '#ffffff', '#101010', '#1b2e1a', '#333333', '#808080', '#ff7f50', '#ff0000', '#00ffff', '#ffd166', '#4b0082', '#e8e8e8'];

/** The palette of `part` with its body in `color`, or as it is drawn. */
function paletteOf(part: TilePiece, color?: string): Readonly<Record<string, string>> {
  const [shape] = pieceProp({ name: '', amount: 5, part, ...(color !== undefined ? { color } : {}) }).shapes;
  if (shape.kind !== 'pixels') throw new Error(`${part} has no pixels`);
  return shape.palette;
}

/** The characters of the body of `part` its picture is drawn with. */
function bodyOf(part: TilePiece): string[] {
  const { rows, body } = PIECE_PICTURES[part];
  const drawn = new Set(rows.join(''));
  return [...body].filter(char => drawn.has(char));
}

const lightnessOf = (color: string) => lightness(rgbOf(color));

describe('PIECE_PICTURES', () => {
  it.each(TILE_PIECES)('shows %s by the picture it always had', part => {
    const { palette, rows } = PIECE_PICTURES[part];
    const colours = rows.map(row => [...row].map(char => palette[char] ?? '-').join('')).join('/');
    expect(hashOf(new TextEncoder().encode(colours))).toBe(PICTURES[part]);
    expect(bodyOf(part).length).toBeGreaterThan(0);
  });
});

describe('pieceProp', () => {
  it('gives the picture as it is drawn without a colour, with the name and the amount of the prop', () => {
    const { palette, rows } = PIECE_PICTURES.bare_tree;
    expect(pieceProp({ name: 'coral', amount: 9, part: 'bare_tree' })).toEqual({ name: 'coral', amount: 9, width: rows[0].length, height: rows.length, grows: false, shapes: [{ kind: 'pixels', x: 0, y: 0, rows, palette }] });
  });

  it.each(TILE_PIECES)('shades the body of %s as it was in any colour, inside an outline darker than all of it', part => {
    const drawn = paletteOf(part);
    const body = bodyOf(part).sort((a, b) => lightnessOf(drawn[a]) - lightnessOf(drawn[b]));
    for (const color of COLORS) {
      const palette = paletteOf(part, color);
      const tones = body.map(char => lightnessOf(palette[char]));
      // Rounding to whole parts of a colour can turn two tones of the same lightness around.
      expect(tones.every((tone, i) => i === 0 || tone >= tones[i - 1] - 0.6), `${color}: ${tones}`).toBe(true);
      if ('o' in palette) expect(lightnessOf(palette['o']), color).toBeLessThan(tones[0]);
      if (tones.length > 1) expect(tones[tones.length - 1] - tones[0], color).toBeGreaterThanOrEqual(14);
    }
  });

  it('leaves the colours that are not of the body, and draws no outline where there is none', () => {
    const [drawn, dyed] = [paletteOf('house'), paletteOf('house', '#4b0082')];
    expect(Object.keys(dyed).filter(char => dyed[char] !== drawn[char]).sort()).toEqual(['o', 'q', 'r']);
    expect(Object.keys(paletteOf('tuft', '#4b0082')).sort()).toEqual(['d', 'l']);
  });
});
