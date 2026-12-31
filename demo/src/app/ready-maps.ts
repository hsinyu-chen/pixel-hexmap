import { centerOf } from 'pixel-hexmap';
import type { CloserWorldSettings } from 'pixel-hexmap/random';
import { vineyard } from '../../../examples/looks';
import { ISLAND, VILLAGE } from '../../../examples/maps';
import type { LanguageId } from './language';
import { read } from './map-file';
import type { NewMap } from './map-state';
import type { Painting } from './near-map/paintings';

export type NameIn = Readonly<Record<LanguageId, string>>;

/** What a map is made from that shows its land from close up as somebody zooms in, and what has a name on it. */
export interface NearPlan {
  readonly settings: CloserWorldSettings;
  readonly paintings?: readonly Painting[];
  /** Each with its number among the `towns` of the settings where it is one of those, in whose order its parts are. */
  readonly places: readonly ({ readonly cell: number; readonly name: NameIn; readonly town?: number } & Readonly<Partial<Record<'quarters' | 'grounds' | 'buildings', readonly { readonly name?: NameIn }[]>>>)[];
}

/** A map that is there already, as its `id` in a link has it. */
export interface ReadyMap extends NewMap {
  readonly id: ReadyMapId;
  /** For one that is to be looked at alone. */
  readonly near?: NearPlan;
}

/** `map` with a vineyard in place of the fields around `at`, so that a look written with the package shows from the start. */
function withVineyard({ cols, rows, cells, looks }: typeof ISLAND, [col, row]: readonly [col: number, row: number]): NewMap {
  const farmland = looks.indexOf('farmland');
  const at = centerOf({ cols, rows }, row * cols + col);
  const isNear = (cell: number) => {
    const { x, y } = centerOf({ cols, rows }, cell);
    return Math.hypot(x - at.x, y - at.y) < 4;
  };
  return { cols, rows, cells: cells.map((look, cell) => (look === farmland && isNear(cell) ? looks.length : look)), looks: [...looks, vineyard] };
}

function numbers(cols: number, ...at: readonly (readonly [col: number, row: number])[]): number[] {
  return at.map(([col, row]) => row * cols + col);
}

/** What gives each of the ready-made maps. A link has no more than the id of one, or for a large one what was painted over it too, so one with other cells needs another id. */
export const READY_MAPS = {
  taiwan: async (): Promise<NewMap> => ({ ...read((await import('../maps/taiwan.json')).default), style: 'modern' }),
  kingdom: async () => (await import('./kingdom')).kingdom(),
  island: (): NewMap => ({ ...withVineyard(ISLAND, [24, 15]), walked: numbers(ISLAND.cols, [27, 6], [26, 4], [17, 18], [17, 16], [18, 14], [21, 14], [22, 12], [21, 10], [16, 10], [13, 11]) }),
  village: (): NewMap => ({ ...withVineyard(VILLAGE, [4, 11]), scale: 'village', walked: numbers(VILLAGE.cols, [14, 1], [13, 4], [13, 6], [10, 6], [7, 7]) }),
} as const;
export type ReadyMapId = keyof typeof READY_MAPS;
export const READY_MAP_IDS = Object.keys(READY_MAPS) as readonly ReadyMapId[];

export function isReadyMapId(value: unknown): value is ReadyMapId {
  return READY_MAP_IDS.some(id => id === value);
}

/** Data that a map is made of, whose owners ask to be named with it. */
export interface MapData {
  readonly shows: 'rivers' | 'cover' | 'heights' | 'roads';
  /** Who has the right to it, in short. */
  readonly owner: string;
  /** What is to be said of it, in the words they ask for. */
  readonly notice: string;
  readonly licence: string;
  readonly url: string;
}

export const MAP_DATA: Readonly<Partial<Record<ReadyMapId, readonly MapData[]>>> = {
  taiwan: [
    {
      shows: 'rivers',
      owner: '經濟部水利署 (Water Resources Agency, Taiwan)',
      notice: '經濟部水利署 2026「河川河道」、「河川支流」 (Water Resources Agency, Ministry of Economic Affairs, Taiwan)。此開放資料依政府資料開放授權條款 (Open Government Data License) 進行公眾釋出，使用者於遵守本條款各項規定之前提下，得利用之。',
      licence: '政府資料開放授權條款－第1版 (Open Government Data License, version 1.0)',
      url: 'https://data.gov.tw/license',
    },
    {
      shows: 'cover',
      owner: '© ESA WorldCover project 2021',
      notice: '© ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium',
      licence: 'CC BY 4.0',
      url: 'https://creativecommons.org/licenses/by/4.0/',
    },
    {
      shows: 'heights',
      owner: '© DLR e.V. and © Airbus Defence and Space GmbH (Copernicus DEM)',
      notice: 'produced using Copernicus WorldDEM-90 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-90',
      licence: 'Copernicus DEM',
      url: 'https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM',
    },
    { shows: 'roads', owner: 'Natural Earth', notice: 'Made with Natural Earth', licence: 'Public domain', url: 'https://www.naturalearthdata.com/about/terms-of-use/' },
  ],
};

/** Fetches the ready-made map `id`. */
export async function whenReady(id: ReadyMapId): Promise<ReadyMap> {
  return { ...await READY_MAPS[id](), id };
}
