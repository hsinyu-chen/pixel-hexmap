import { drawnCentre } from 'pixel-hexmap';
import { vineyard } from '../../../examples/looks';
import { ISLAND, VILLAGE } from '../../../examples/maps';
import type { NewMap } from './map-state';
import { randomMap } from './random-map';

/** `map` with a vineyard in place of the fields around `at`, so that a look written with the package shows from the start. */
function withVineyard({ cols, rows, cells, looks }: typeof ISLAND, [atCol, atRow]: readonly [col: number, row: number]): NewMap {
  const farmland = looks.indexOf('farmland');
  const at = drawnCentre(atCol, atRow);
  const isNear = (cell: number) => {
    const { x, y } = drawnCentre(cell % cols, Math.floor(cell / cols));
    return Math.hypot(x - at.x, y - at.y) < 4;
  };
  return { cols, rows, cells: cells.map((look, cell) => (look === farmland && isNear(cell) ? looks.length : look)), looks: [...looks, vineyard] };
}

function numbers(cols: number, ...at: readonly (readonly [col: number, row: number])[]): number[] {
  return at.map(([col, row]) => row * cols + col);
}

/** The maps to begin with. */
export const START_MAPS = {
  island: (): NewMap => ({ ...withVineyard(ISLAND, [29, 13]), walked: numbers(ISLAND.cols, [27, 6], [26, 4], [17, 18], [17, 16], [18, 14], [21, 14], [22, 12], [21, 10], [16, 10], [13, 11]) }),
  village: (): NewMap => ({ ...withVineyard(VILLAGE, [4, 11]), scale: 'village', walked: numbers(VILLAGE.cols, [14, 1], [13, 4], [13, 6], [10, 6], [7, 7]) }),
  random: (): NewMap => randomMap(Math.floor(Math.random() * 2 ** 31)),
} as const;
export type StartMapId = keyof typeof START_MAPS;
