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
