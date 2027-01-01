import type { ThingName } from './room-things.js';

/** What each thing in a room is, in words for a model that is asked which one the furniture of a setting is. */
export const THING_SUBJECTS: Readonly<Record<ThingName, string>> = {
  bed: 'a bed for one', wide_bed: 'a bed for two', bunk: 'beds above each other', mat: 'bedding on the floor',
  sofa: 'a sofa for two or three', corner_sofa: 'a sofa in the shape of an L', armchair: 'a large soft seat for one', chair: 'a chair', stool: 'a seat without a back', bench: 'a long seat', cushion: 'a cushion to sit on',
  table: 'a table', long_table: 'a long table', low_table: 'a table for people who sit low', desk: 'a table to write or work at', computer: 'a desk with a screen', counter: 'a counter or a bar',
  shelf: 'open shelves, a rack', bookcase: 'shelves of books', cabinet: 'a closed cupboard, a sideboard', wardrobe: 'for clothes', locker: 'of metal', chest: 'a chest, a trunk', safe: 'locked, of iron', crate: 'a crate, a box', barrel: 'a barrel, a keg', sack: 'a sack',
  hearth: 'an open fire to sit by', stove: 'to cook on', sink: 'a sink, a washstand', fridge: 'a fridge', washer: 'a washing machine', bath: 'a bath, a tub, a shower', toilet: 'a toilet',
  weapon_rack: 'for weapons, also a dummy or a target', armour: 'armour or a suit on a stand', workbench: 'to make or mend things at', forge: 'a forge or a furnace', anvil: 'an anvil',
  machine: 'an engine, a generator, a device that runs', tank: 'for water, gas or fuel', console: 'to steer or watch from', projector: 'a map or a picture of light, a wall of screens', crystal: 'a crystal, a circle or a stone with power in it',
  altar: 'an altar, a small shrine', statue: 'a statue', screen: 'a folding screen', board: 'a board on the wall', lamp: 'a lamp, a lantern, candles', rug: 'a rug', plant: 'a plant in a pot, a flower bed', tree: 'a tree', well: 'a well, a basin of water outside', vehicle: 'a car, a cart, a craft',
  other: 'none of these',
};
