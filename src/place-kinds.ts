/** The kinds of place there is a small picture of, for a map that names places. A file may name them: one taken away or renamed leaves places without a picture. */
export const PLACE_KINDS = [
  'town', 'village', 'house', 'inn', 'shop', 'market', 'castle', 'palace', 'tower', 'gate', 'temple', 'shrine', 'monument', 'graveyard',
  'harbour', 'lighthouse', 'bridge', 'crossroads', 'pass', 'farm', 'mill', 'well', 'mine', 'quarry', 'saltworks', 'factory',
  'camp', 'cave', 'ruins', 'lair', 'pavilion', 'garden', 'woods', 'peak', 'water', 'beach',
  'office', 'skyscraper', 'station', 'laboratory', 'spaceport', 'shelter',
] as const;
export type PlaceKind = typeof PLACE_KINDS[number];

export function isPlaceKind(value: unknown): value is PlaceKind {
  return PLACE_KINDS.some(kind => kind === value);
}

/** The buildings that are no kind of place: a list of places that a model picks from stays as it was measured. */
const OWN_BUILDING_KINDS = ['cathedral', 'academy', 'guild', 'traders', 'library', 'arena', 'keep', 'barracks', 'townhall', 'stable', 'smithy', 'warehouse'] as const;
export type OwnBuildingKind = typeof OWN_BUILDING_KINDS[number];

/** What a `structure` can be, for one that is not just the large building of its style: the places that are one building, and more of them. */
export const BUILDING_KINDS = [
  'castle', 'palace', 'tower', 'gate', 'temple', 'shrine', 'monument', 'inn', 'shop', 'market', 'lighthouse', 'mill', 'factory', 'pavilion',
  'office', 'skyscraper', 'station', 'laboratory', ...OWN_BUILDING_KINDS,
] as const satisfies readonly (PlaceKind | OwnBuildingKind)[];
export type BuildingKind = typeof BUILDING_KINDS[number];

export function isBuildingKind(value: unknown): value is BuildingKind {
  return BUILDING_KINDS.some(kind => kind === value);
}
