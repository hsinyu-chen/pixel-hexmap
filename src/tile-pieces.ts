/** The names a recipe gives the ready-made small pictures by, as the `part` of a prop: one taken away or renamed leaves recipes with a prop that cannot be read. */
export const TILE_PIECES = [
  'tree', 'pine', 'blossom_tree', 'bare_tree', 'twisted_tree', 'fallen_trunk', 'bamboo', 'bush', 'tuft', 'reeds', 'flowers', 'crops', 'cactus', 'lotus',
  'mushrooms', 'umbrella_tree', 'bulb_tree', 'spore_pod',
  'rock', 'boulder', 'standing_rock', 'drifting_rock', 'crater', 'crystals', 'leaning_crystals',
  'skull', 'horned_skull', 'standing_stones', 'broken_column', 'broken_wall', 'rubble', 'graves', 'lantern',
  'house', 'tower', 'hut', 'dome', 'barrel', 'jars', 'burning_drum',
  'gear', 'pipes', 'tanks', 'console', 'hatch', 'scrap', 'reactor',
] as const;
export type TilePiece = typeof TILE_PIECES[number];
