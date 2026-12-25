import { lettered } from './maps.ts';
// #region style
import { readTileRecipe, type OwnTileSet, type WrittenRecipe } from 'pixel-hexmap';
import { hexScene } from 'pixel-hexmap/draw';

function recipe(written: object): WrittenRecipe {
  const { recipe, problems } = readTileRecipe(written);
  if (!recipe || problems.length > 0) throw new Error(JSON.stringify(problems));
  return recipe;
}

const [paper, ink, faded, red] = ['#e6d3a8', '#5b4028', '#c9ae7c', '#a8432e'];
const grain = { pattern: 'grains', color: '#dbc594', size: 1, amount: 3 };

const parchment: OwnTileSet = {
  sea: recipe({ height: 0, liquid: true, ground: { base: '#c3b489', layers: [{ pattern: 'waves', color: '#8f7d55', size: 9, amount: 4 }] } }),
  grass: recipe({ height: 3, ground: { base: paper, layers: [grain] }, props: [{ part: 'tuft', color: faded, amount: 2 }] }),
  beach: recipe({ height: 2, ground: { base: '#efe0ba', layers: [grain] } }),
  forest: recipe({ height: 4, ground: { base: '#dcc695', layers: [grain] }, props: [{ part: 'tree', color: '#8a7546', amount: 8 }] }),
  hills: recipe({ height: 5, ground: { base: '#dfca9b', layers: [{ pattern: 'waves', color: faded, size: 12, amount: 4 }] } }),
  mountain: recipe({
    height: 8,
    ground: { base: '#cfb888', layers: [grain] },
    props: [{ name: 'peak', amount: 6, width: 24, height: 20, grows: true, shapes: [{ kind: 'peak', x: 0, y: 0, w: 24, h: 20, color: '#a98d5f', top: '#f5e9cb' }] }],
  }),
  road: recipe({ height: 3, ground: { base: '#b08d58' }, strip: { width: 3, line: ink }, markings: 'drawn' }),
  town: recipe({ height: 3, land: 'around', ground: { base: paper }, props: [{ part: 'house', color: red, amount: 7 }] }),
};

const drawnOnPaper = (map: Parameters<typeof hexScene>[0]) => hexScene({ ...map, set: parchment });
// #endregion

export const scene = drawnOnPaper(lettered([
  '~~~~~~~~~~~~~~~~',
  '~~~bbb~~~~bbb~~~',
  '~~b..ff^^^..bb~~',
  '~bb.ff^^^^^h..b~',
  '~b.fff^^^^hh.T.b',
  '~b..f.hh^h...T.b',
  '~bb.T......==.b~',
  '~~b.T======..b~~',
  '~~~bb..ff...bb~~',
  '~~~~~bbbbbbb~~~~',
  '~~~~~~~~~~~~~~~~',
]));

export { parchment };
