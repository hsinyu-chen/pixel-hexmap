import type { StyleId } from '../styles.js';
import type { TileFerry, TileRecipe } from '../tile-recipe.js';

const LAMPLIGHT = '#ffe08a';

/** The boat that each style has for its ferries. */
const FERRIES: Readonly<Record<StyleId, Omit<TileFerry, 'jetty'>>> = {
  medieval: { form: 'sail', color: '#a8743f', trim: '#7a4a28', roof: '#b5533c', sail: '#f0e6cc' },
  eastern: { form: 'canopy', color: '#9a6238', trim: '#6b3f24', roof: '#5b544c', lamp: '#ff9a4a' },
  xianxia: { form: 'pavilion', color: '#e6dcc0', trim: '#7cc4b8', roof: '#3f9c96', lamp: '#fff2b0' },
  oasis: { form: 'lateen', color: '#b0743f', trim: '#2f93b0', sail: '#fff6e0' },
  steampunk: { form: 'steam', color: '#a05a45', trim: '#c8954f', roof: '#7d7480', lamp: LAMPLIGHT },
  western: { form: 'raft', color: '#b98654', trim: '#7f5532', roof: '#a4513a', lamp: LAMPLIGHT },
  modern: { form: 'motor', color: '#f2f4f4', trim: '#2f6fb0', roof: '#d8dcde', lamp: '#fff0c4', glass: '#466e96' },
  cyberpunk: { form: 'motor', color: '#4a5080', trim: '#ff6fb8', roof: '#4ff0f0', lamp: '#4ff0f0' },
  space: { form: 'pod', color: '#d6e0ec', trim: '#8fa4bc', roof: '#6ff2ff', lamp: '#6ff2ff', glass: '#4696be' },
  colony: { form: 'motor', color: '#d5d0c8', trim: '#f08a3c', roof: '#aab1b8', lamp: '#fff2b0' },
  wasteland: { form: 'raft', color: '#8f7350', trim: '#a8522e', roof: '#7f8a86', lamp: '#ffcf70' },
  gothic: { form: 'gondola', color: '#4a4256', trim: '#7a3348', roof: '#5a3448', lamp: '#ffcf70' },
  infernal: { form: 'gondola', color: '#5a3a3a', trim: '#c8452c', roof: '#8a2a2c', lamp: '#ffb04a' },
  ironfaith: { form: 'motor', color: '#6c7a8b', trim: '#8f2f33', roof: '#b99a56', lamp: '#ffc861' },
};

/** The ferry of a style, whose jetties are of the planks of its small `bridge`: `lake` is the water of one with none beside it. */
export function ferryOf(style: StyleId, lake: TileRecipe, { bridge }: TileRecipe): TileRecipe {
  return { ...lake, props: [], ferry: { ...FERRIES[style], jetty: bridge?.small?.color } };
}
