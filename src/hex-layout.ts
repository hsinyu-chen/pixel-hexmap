/** A point of the drawn map in cells from its top left corner, x eastward and y southward. */
export interface MapPoint {
  readonly x: number;
  readonly y: number;
}

/** How far the hexagons of a row stand off the grid's columns, in cells: to the west in the first row and every other one, to the east in the rest. */
const ROW_SHIFT = 0.25;

/** The room around the grid on every side of the drawn map, in cells, which the hexagons on its edge reach into. */
const PAD = 0.25;

/** The distance from a hexagon's centre to its slanted sides, in cells, and the unit normal of those sides. */
const SLANT = 0.5547;
const NORMAL_X = 0.5547;
const NORMAL_Y = 0.83205;

/** Whether the hexagons of a row, counted from 0, stand half a cell to the east of the ones in the rows beside it: row 1 and every other one. */
export function standsEast(row: number): boolean {
  return Math.abs(row) % 2 === 1;
}

/** Where the centre of the cell in a column and a row, both counted from 0, is drawn, on the map or off it; cells are square data shown as hexagons, each row half a cell off the ones beside it. */
export function centerAt(col: number, row: number): MapPoint {
  return { x: col + 0.5 + PAD + (standsEast(row) ? ROW_SHIFT : -ROW_SHIFT), y: row + 0.5 + PAD };
}

/** Where the centre of a cell of a map is drawn, by the number of the cell, `row * cols + col`, both counted from 0. Throws for one that the map does not have. */
export function centerOf({ cols, rows }: GridSize, cell: number): MapPoint {
  if (!Number.isInteger(cell) || cell < 0 || cell >= cols * rows) throw new Error(`The cell is ${cell}; the cells of the map go from 0 to ${cols * rows - 1}.`);
  return centerAt(cell % cols, Math.floor(cell / cols));
}

/** How many columns and rows a map has. */
export interface GridSize {
  readonly cols: number;
  readonly rows: number;
}

/** A part of a map, whose cells have numbers of their own, `row * cols + col` from its own corner. All else is counted from the corner of the map: columns and rows, points and pixels. */
export interface MapPart extends GridSize {
  /** The column and the row of the map that its first ones are. */
  readonly west: number;
  readonly north: number;
}

/** The six sides of a hexagon clockwise from the east: how far the centre of the cell past each is off its own. The one across from a side is three on. */
export const SIDES = [[1, 0], [0.5, 1], [-0.5, 1], [-1, 0], [-0.5, -1], [0.5, -1]] as const;

/** The column and the row, counted from 0, of the cell past a side of another, on the grid or off it. */
export function pastSide(col: number, row: number, side: number): readonly [col: number, row: number] {
  const [dx, dy] = SIDES[side];
  return [dy === 0 ? col + dx : col + dx + (standsEast(row) ? 0.5 : -0.5), row + dy];
}

/** The cells beside another on the map, by their numbers, `row * cols + col`, clockwise from the east: six, or fewer at its edge. */
export function neighborsOf({ cols, rows }: GridSize, cell: number): number[] {
  return SIDES.map((_, side) => pastSide(cell % cols, Math.floor(cell / cols), side))
    .filter(([col, row]) => col >= 0 && row >= 0 && col < cols && row < rows)
    .map(([col, row]) => row * cols + col);
}

/** The width and height of the drawn map of `cols` × `rows` cells, in cells. */
export function mapSpan({ cols, rows }: GridSize): { readonly width: number; readonly height: number } {
  return { width: cols + 2 * PAD, height: rows + 2 * PAD };
}

/** How far a point `dx`, `dy` off a hexagon's centre lies outside it, in cells; negative inside. */
export function hexDistance(dx: number, dy: number): number {
  const x = Math.abs(dx);
  const y = Math.abs(dy);
  return Math.max(x - 0.5, x * NORMAL_X + y * NORMAL_Y - SLANT);
}

/** How far a hexagon reaches north and south of its centre `dx` cells beside it; negative where it does not reach. */
export function halfHeightAt(dx: number): number {
  const x = Math.abs(dx);
  return x > 0.5 ? -Infinity : (SLANT - x * NORMAL_X) / NORMAL_Y;
}

/** How far a hexagon reaches north and south of its centre at most, in cells. */
export const HALF_HEIGHT = halfHeightAt(0);

/**
 * How far what {@link cellAt} counts to a cell reaches, in cells: from `north` to `south` past the top of its row and from
 * `west` to `east` past the left of its column, both counted from 0. The gaps at the edge of the map are in it.
 */
export const CELL_REACH = { north: -0.19, south: 1.69, west: 0, east: 1.5 } as const;

/** The cell a point of the drawn map of `size` is in, by its number: `row * cols + col`, both counted from 0. One in a gap between the hexagons at the edge of the map is in the nearest. Null off the map. */
export function cellAt(size: GridSize, { x, y }: MapPoint): number | null {
  const { width, height } = mapSpan(size);
  if (x < 0 || y < 0 || x >= width || y >= height) return null;
  let best: number | null = null;
  let least = Infinity;
  for (let row = Math.max(0, Math.floor(y) - 1); row < Math.min(size.rows, Math.floor(y) + 2); row++) {
    for (let col = Math.max(0, Math.floor(x) - 1); col < Math.min(size.cols, Math.floor(x) + 1); col++) {
      const centre = centerAt(col, row);
      const distance = hexDistance(x - centre.x, y - centre.y);
      if (distance < least) [best, least] = [row * size.cols + col, distance];
    }
  }
  return best;
}
