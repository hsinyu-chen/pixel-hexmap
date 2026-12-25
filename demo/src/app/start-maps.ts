import { drawnCentre, type HexMap } from 'pixel-hexmap';
import { ISLAND, VILLAGE } from '../../../examples/maps';
import { randomMap } from './random-map';

/** A map to begin with: its cells by their number, each with the place of its look among those of the page. */
export interface StartMap {
  readonly cols: number;
  readonly rows: number;
  readonly cells: readonly number[];
  readonly scale: 'region' | 'village';
  /** The cells somebody walked over, the last one where they are. */
  readonly walked: readonly number[];
}

/** The place of the look of one's own among those of the page: after the built-in ones. */
export const OWN = ISLAND.looks.length;

type Cells = HexMap & { readonly cells: readonly number[] };

/** `map` with the fields around `at` in the look of one's own, so that a change of it shows at once. */
function withOwnFields({ cols, rows, cells, looks }: Cells, [atCol, atRow]: readonly [col: number, row: number]): Pick<StartMap, 'cols' | 'rows' | 'cells'> {
  const farmland = looks.indexOf('farmland');
  const at = drawnCentre(atCol, atRow);
  const isNear = (cell: number) => {
    const { x, y } = drawnCentre(cell % cols, Math.floor(cell / cols));
    return Math.hypot(x - at.x, y - at.y) < 4;
  };
  return { cols, rows, cells: cells.map((look, cell) => (look === farmland && isNear(cell) ? OWN : look)) };
}

function numbers(cols: number, ...at: readonly (readonly [col: number, row: number])[]): number[] {
  return at.map(([col, row]) => row * cols + col);
}

export const START_MAPS = {
  island: { label: 'Island', make: (): StartMap => ({ ...withOwnFields(ISLAND, [29, 13]), scale: 'region', walked: numbers(ISLAND.cols, [27, 6], [26, 4], [17, 18], [17, 16], [18, 14], [21, 14], [22, 12], [21, 10], [16, 10], [13, 11]) }) },
  village: { label: 'Village', make: (): StartMap => ({ ...withOwnFields(VILLAGE, [4, 11]), scale: 'village', walked: numbers(VILLAGE.cols, [14, 1], [13, 4], [13, 6], [10, 6], [7, 7]) }) },
  random: { label: 'Random', make: (): StartMap => randomMap(Math.floor(Math.random() * 2 ** 31)) },
} as const;
export type StartMapId = keyof typeof START_MAPS;
