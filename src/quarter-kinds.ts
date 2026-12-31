/** What a quarter of a town can be, whatever the time and the place: what is there follows from it, in every style. A file may name them: one taken away or renamed leaves quarters without a kind. */
export const QUARTER_KINDS = [
  'fine', 'ordinary', 'poor', 'old', 'shops', 'market', 'pleasure', 'works', 'harbour', 'station', 'government', 'temples', 'learning', 'military', 'gardens', 'farms', 'ruined',
] as const;
export type QuarterKind = typeof QUARTER_KINDS[number];

export function isQuarterKind(value: unknown): value is QuarterKind {
  return QUARTER_KINDS.some(kind => kind === value);
}
