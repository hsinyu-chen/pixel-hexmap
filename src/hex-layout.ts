/** A point of the drawn map in cells from its top left corner, x eastward and y southward. */
export interface MapPoint {
  readonly x: number;
  readonly y: number;
}

/** How far two points are apart. */
export function farFrom(one: MapPoint, other: MapPoint): number {
  const [dx, dy] = [one.x - other.x, one.y - other.y];
  return Math.sqrt(dx * dx + dy * dy);
}

/** How far the hexagons of a row stand off the grid's columns, in cells: to the west in the first row and every other one, to the east in the rest. */
const ROW_SHIFT = 0.25;

/** The room around the grid on every side of the drawn map, in cells, which the hexagons on its edge reach into. */
export const PAD = 0.25;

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
  return centerIn(wholeOf({ cols, rows }), cell);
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

/** A rectangle of cells by their columns and rows, `east` and `south` the last. */
export interface CellRect {
  readonly west: number;
  readonly north: number;
  readonly east: number;
  readonly south: number;
}

/** All of a map as a part of it. */
export function wholeOf({ cols, rows }: GridSize): MapPart {
  return { cols, rows, west: 0, north: 0 };
}

/** Where the cells of something are and nothing else of it, for what asks at every pixel: V8 is only fast with a few kinds of objects at one place. */
export function placeOf({ cols, rows, west, north }: MapPart): MapPart {
  return { cols, rows, west, north };
}

/** The column of a cell of `part`. */
export function colIn(part: MapPart, cell: number): number {
  return part.west + cell % part.cols;
}

/** The row of a cell of `part`. */
export function rowIn(part: MapPart, cell: number): number {
  return part.north + Math.floor(cell / part.cols);
}

/** The number in `part` of the cell in a column and a row; -1 for one that is not in it. */
export function numberIn({ cols, rows, west, north }: MapPart, col: number, row: number): number {
  const c = col - west;
  const r = row - north;
  return c >= 0 && r >= 0 && c < cols && r < rows ? r * cols + c : -1;
}

/** Where the centre of a cell of `part` is drawn. */
export function centerIn(part: MapPart, cell: number): MapPoint {
  return centerAt(colIn(part, cell), rowIn(part, cell));
}

/** The numbers of the cells of `part` that are in `rect`, row by row; `rect` can end between two cells and go past the part. */
export function cellsIn(part: MapPart, { west, north, east, south }: CellRect): number[] {
  const cells: number[] = [];
  for (let row = Math.max(part.north, Math.floor(north)); row <= Math.min(part.north + part.rows - 1, south); row++) {
    for (let col = Math.max(part.west, Math.floor(west)); col <= Math.min(part.west + part.cols - 1, east); col++) cells.push(numberIn(part, col, row));
  }
  return cells;
}

/** The rectangle of all cells of `part`, for what is not asked at every pixel: V8 keeps numbers that can have a fraction in a {@link CellRect}, which are slow to count cells with. */
export function extentOf({ cols, rows, west, north }: MapPart): CellRect {
  return { west, north, east: west + cols - 1, south: north + rows - 1 };
}

/** Whether two rectangles have a cell in common. */
export function share(a: CellRect, b: CellRect): boolean {
  return a.west <= b.east && b.west <= a.east && a.north <= b.south && b.north <= a.south;
}

/** The part of `rect` that is in `all`. */
export function inside(rect: CellRect, all: CellRect): CellRect {
  return { west: Math.max(rect.west, all.west), north: Math.max(rect.north, all.north), east: Math.min(rect.east, all.east), south: Math.min(rect.south, all.south) };
}

/** The six sides of a hexagon clockwise from the east: how far the centre of the cell past each is off its own. The one across from a side is three on. */
export const SIDES = [[1, 0], [0.5, 1], [-0.5, 1], [-1, 0], [-0.5, -1], [0.5, -1]] as const;
/** The numbers of them. */
export const ALL_SIDES: readonly number[] = SIDES.map((_, side) => side);

/** The side `by` further round, clockwise. */
export function turned(side: number, by: number): number {
  return (side + by) % SIDES.length;
}

/** The runs of sides beside each other that `sides` lie in around a cell, each clockwise. */
export function runsOf(sides: readonly number[]): number[][] {
  if (sides.length === SIDES.length) return [[...sides]];
  return sides.filter(side => !sides.includes(turned(side, 5))).map(first => {
    const end = ALL_SIDES.find(by => !sides.includes(turned(first, by))) ?? 0;
    return ALL_SIDES.slice(0, end).map(by => turned(first, by));
  });
}

/** The column and the row, counted from 0, of the cell past a side of another, on the grid or off it. */
export function pastSide(col: number, row: number, side: number): readonly [col: number, row: number] {
  const [dx, dy] = SIDES[side];
  return [dy === 0 ? col + dx : col + dx + (standsEast(row) ? 0.5 : -0.5), row + dy];
}

/** The cells beside another on the map, by their numbers, `row * cols + col`, clockwise from the east: six, or fewer at its edge. */
export function neighborsOf(size: GridSize, cell: number): number[] {
  return besideIn(wholeOf(size), cell).filter(at => at >= 0);
}

/** The numbers in `part` of the cells past each side of one of its cells; -1 for one that is not in it. */
export function besideIn(part: MapPart, cell: number): number[] {
  const [col, row] = [colIn(part, cell), rowIn(part, cell)];
  return SIDES.map((_, side) => {
    const [c, r] = pastSide(col, row, side);
    return numberIn(part, c, r);
  });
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
export function cellAt(size: GridSize, point: MapPoint): number | null {
  const cell = cellIn(wholeOf(size), point);
  return cell < 0 ? null : cell;
}

/** {@link cellAt} for a part of a map, whose edge counts as that of a map; -1 past it. */
export function cellIn(part: MapPart, { x, y }: MapPoint): number {
  const { width, height } = mapSpan(part);
  if (x < part.west || y < part.north || x >= part.west + width || y >= part.north + height) return -1;
  let best = -1;
  let least = Infinity;
  for (let row = Math.max(part.north, Math.floor(y) - 1); row <= Math.min(part.north + part.rows - 1, y + 1); row++) {
    for (let col = Math.max(part.west, Math.floor(x) - 1); col <= Math.min(part.west + part.cols - 1, x); col++) {
      const centre = centerAt(col, row);
      const distance = hexDistance(x - centre.x, y - centre.y);
      if (distance < least) [best, least] = [numberIn(part, col, row), distance];
    }
  }
  return best;
}
