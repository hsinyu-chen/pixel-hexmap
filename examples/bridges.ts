import { hexScene } from 'pixel-hexmap/draw';
// #region use
const crossing = hexScene({
  cols: 5,
  rows: 3,
  cells: [
    0, 1, 1, 1, 0,
    2, 3, 3, 3, 2,
    0, 1, 1, 1, 0,
  ],
  looks: ['grass', 'river', 'road', { kind: 'bridge', size: 'large' }],
});
// #endregion

// #region recipe
import { readTileRecipe } from 'pixel-hexmap';

const { recipe: glassBridge, problems } = readTileRecipe({
  height: 3,
  ground: { base: '#8a8f98' },
  bridge: {
    small: { form: 'rope', color: '#a9825a' },
    large: { form: 'stays', color: '#dfe6ee', lamp: '#fff2c0', shines: '#7fd6ff' },
  },
  size: 'large',
});
// #endregion

export { crossing, glassBridge, problems };
