import { hexScene } from 'pixel-hexmap/draw';
// #region recipe
import { readTileRecipe } from 'pixel-hexmap';

const { recipe: vineyard, problems } = readTileRecipe({
  height: 4,
  ground: {
    base: '#9a8a55',
    layers: [
      { pattern: 'stripes', color: '#7d7043', size: 5, amount: 4 },
      { pattern: 'grains', color: '#b3a46c', size: 1, amount: 2 },
    ],
  },
  layout: 'rows',
  props: [
    { part: 'bush', color: '#7a3b78', amount: 8 },
    {
      name: 'windmill',
      amount: 2,
      width: 11,
      height: 14,
      shapes: [{
        kind: 'pixels',
        rows: [
          'l.......l..',
          '.l.....l...',
          '..l.o.l....',
          '...lol.....',
          '..orlro....',
          '..olrlo....',
          '.ol...lo...',
          '.lwwwvwl...',
          'l.owwvo.l..',
          '..owwvo....',
          '.owwwvvo...',
          '.owwkvvo...',
          '.owwkvvo...',
          '.ooooooo...',
        ],
        palette: { o: '#3a2a22', r: '#b4472f', w: '#e9dcc0', v: '#c4b290', k: '#6b4426', l: '#fff6de' },
      }],
    },
  ],
});
for (const { path, message } of problems) console.warn(path.join('.'), message);
// #endregion

// #region use
const scene = hexScene({
  cols: 3,
  rows: 2,
  cells: [0, 1, 1, 2, 1, 3],
  looks: [
    'forest',                                            // a name
    vineyard,                                            // a recipe
    { kind: 'town', density: 'dense', size: 'large' },   // a name with settings
    { kind: 'forest', set: 'gothic' },                   // a name in a style of its own
  ],
});
// #endregion

export { problems, scene, vineyard };
