/** What a quarter of a town can be, whatever the time and the place: what is there follows from it, in every style. A file may name them: one taken away or renamed leaves quarters without a kind. */
export const QUARTER_KINDS = [
  'fine', 'ordinary', 'poor', 'old', 'shops', 'market', 'pleasure', 'works', 'harbour', 'station', 'government', 'temples', 'learning', 'military', 'gardens', 'farms', 'ruined',
] as const;
export type QuarterKind = typeof QUARTER_KINDS[number];

export function isQuarterKind(value: unknown): value is QuarterKind {
  return QUARTER_KINDS.some(kind => kind === value);
}

/** What a quarter of a town can be meant for, as a plan of the town would have it: each is some of the kinds, and what life is like somewhere in it tells which one is there. */
export const QUARTER_ZONES = ['homes', 'mixed', 'trade', 'industry', 'port', 'campus', 'civic', 'green', 'guard', 'farms'] as const;
export type QuarterZone = typeof QUARTER_ZONES[number];

export function isQuarterZone(value: unknown): value is QuarterZone {
  return QUARTER_ZONES.some(zone => zone === value);
}
