import { hexScene } from 'pixel-hexmap/draw';
// #region use
const landing = hexScene({
  cols: 5,
  rows: 3,
  cells: [
    0, 0, 2, 0, 0,
    1, 1, 3, 1, 1,
    0, 0, 2, 0, 0,
  ],
  looks: ['grass', 'river', 'road', 'ferry'],
});
// #endregion

// #region recipe
import { readTileRecipe } from 'pixel-hexmap';

const { recipe: redSteamer, problems } = readTileRecipe({
  height: 1,
  liquid: true,
  ground: { base: '#3f8fbf' },
  ferry: { form: 'steam', color: '#a8322d', trim: '#f2e6c8', lamp: '#ffd98a', jetty: '#8a6a45' },
});
// #endregion

export { landing, problems, redSteamer };
