import type { PlaceKind } from '../place-kinds.js';
import type { TilePiece } from '../tile-pieces.js';
import type { TilePicture, TileRecipe, TileShape } from '../tile-recipe.js';
import { PIECE_PICTURES } from './pieces.js';
import { pixelPicture } from './tile-parts.js';

/** The pictures a style has of its own for kinds of place, each at most 32 pixels wide and 36 high. */
export type Places = Readonly<Partial<Record<PlaceKind, TilePicture>>>;

/** What stands on the ground of `recipe` by the name `name`. */
export function standing(recipe: TileRecipe, name: string): TilePicture {
  const prop = recipe.props.find(prop => prop.name === name);
  if (!prop) throw new Error(`"${name}": Nothing of this name stands there; there are ${recipe.props.map(prop => prop.name).join(', ')}.`);
  return prop;
}

export function piece(part: TilePiece): TilePicture {
  const { palette, rows, shines } = PIECE_PICTURES[part];
  return pixelPicture(palette, rows, shines);
}

/** Pictures put together, the last one in front, each with its top left corner at `x`, `y`. */
export function grouped(...parts: readonly (readonly [picture: TilePicture, x: number, y: number])[]): TilePicture {
  return {
    width: Math.max(...parts.map(([{ width }, x]) => x + width)),
    height: Math.max(...parts.map(([{ height }, , y]) => y + height)),
    shapes: parts.flatMap(([{ shapes }, x, y]) => shapes.map((shape): TileShape => ({ ...shape, x: shape.x + x, y: shape.y + y }))),
  };
}
