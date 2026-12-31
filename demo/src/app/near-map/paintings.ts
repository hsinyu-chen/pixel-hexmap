import { centerOf, type MapPart, type MapPoint, type TerrainLook } from 'pixel-hexmap';
import type { CloserWorld } from 'pixel-hexmap/random';

type Things = 'quarters' | 'grounds' | 'buildings';
type Spot = readonly [col: number, row: number];

/** Cells of the map from close up that somebody painted by hand, over a town and what is around it. Their columns and rows count from the cell in the middle of the town, or from the one above that in an even row. */
export interface Painting {
  /** The place of the town among the `towns` of the settings. */
  readonly town: number;
  /** The column and the row of the first letter; the row is even. */
  readonly west: number;
  readonly north: number;
  /** The look that each letter stands for. */
  readonly looks: Readonly<Record<string, TerrainLook>>;
  /** A letter for each cell; a dot leaves what is there. */
  readonly rows: readonly string[];
  /** Where the things of the town are now, in the order of the settings. */
  readonly places?: Readonly<Partial<Record<Things, readonly (Spot | null)[]>>>;
}

/** The paintings of a map from close up, laid over what is made for it. */
export class Paintings {
  private readonly laid: readonly { readonly painting: Painting; readonly zero: Spot; readonly places: ReadonlyMap<string, number> }[];

  /** @param placeOf The number that a look has in the cells of the map. */
  constructor(private readonly world: Pick<CloserWorld, 'cols' | 'rows' | 'towns'>, paintings: readonly Painting[], placeOf: (look: TerrainLook) => number) {
    this.laid = paintings.map(painting => {
      const { x, y } = world.towns[painting.town].middle;
      return { painting, zero: [Math.round(x), 2 * Math.round(y / 2)], places: new Map(Object.entries(painting.looks).map(([letter, look]) => [letter, placeOf(look)])) };
    });
  }

  /** Puts what is painted on a part into its `cells`. */
  layOver({ west, north, cols, rows }: MapPart, cells: Uint16Array): void {
    for (const { painting, zero, places } of this.laid) {
      const [left, top] = [zero[0] + painting.west - west, zero[1] + painting.north - north];
      painting.rows.forEach((letters, j) => {
        const row = top + j;
        if (row < 0 || row >= rows) return;
        for (let i = Math.max(0, -left); i < letters.length && left + i < cols; i++) if (letters[i] !== '.') cells[row * cols + left + i] = places.get(letters[i])!;
      });
    }
  }

  /** Where the things of a town are on its painting: null for one that is not said there, and for all of a town without one. */
  spotsOf(town: number, kind: Things): readonly (MapPoint | null)[] | null {
    const one = this.laid.find(({ painting }) => painting.town === town);
    const spots = one?.painting.places?.[kind];
    return spots ? spots.map(spot => spot && centerOf(this.world, (one.zero[1] + spot[1]) * this.world.cols + one.zero[0] + spot[0])) : null;
  }
}
