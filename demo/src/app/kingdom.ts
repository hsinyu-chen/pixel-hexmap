import { readLook, type HexMap, type MapPoint } from 'pixel-hexmap';
import type { CloserTown, CloserWorldSettings, TownPainting } from 'pixel-hexmap/random';
import { read, type MapFile } from './map-file';
import type { NewMap } from './map-state';
import type { NameIn, NearPlan } from './ready-maps';

interface Place {
  readonly cell: number;
  readonly name: NameIn;
}

interface Part {
  readonly at: MapPoint;
  readonly name?: NameIn;
}

/** A place that has a map from close up of its own, with what is where in it and around it. */
interface Town extends Place {
  readonly quarters?: readonly Part[];
  readonly grounds?: readonly Part[];
  readonly buildings?: readonly Part[];
}

interface Country extends MapFile {
  /** How many kilometres a cell is across. */
  readonly cellSize: number;
  readonly towns: readonly Town[];
  readonly others: readonly Place[];
}

/** What is painted over the town that has the place `town` in the list of the country. */
interface PaintedTown extends TownPainting {
  readonly town: number;
}

export async function kingdom(): Promise<NewMap & { readonly near: NearPlan }> {
  const [{ default: country }, { default: painted }] = await Promise.all([import('../maps/kingdom.json'), import('../maps/kingdom-towns.json')]);
  const { cellSize, towns, others, ...file } = country as unknown as Country;
  const map: NewMap = { ...read(file), style: 'medieval' };
  const paintings = new Map((painted as unknown as readonly PaintedTown[]).map(({ town, ...painting }): [number, TownPainting] => [town, { ...painting, looks: Object.fromEntries(Object.entries(painting.looks).map(([letter, look]) => [letter, readLook(look).look])) }]));
  const settings: CloserWorldSettings = { map: map as HexMap, cellSize, towns: (towns as readonly CloserTown[]).map((town, i) => ({ ...town, painting: paintings.get(i) })) };
  return { ...map, walked: [towns[0].cell], near: { settings, places: [...towns.map((town, i) => ({ ...town, town: i })), ...others] } };
}
