import { mapFromAnswer, mapPrompt } from 'pixel-hexmap/prompt';
import { isPageStyleId, type NewMap } from '../map-state';
import type { Question } from '../models/asking';
import { MAP_SIZE } from '../random-map';

/** A map that a model laid out. */
export interface PlannedMap {
  /** Walked from its first town or large building, or from a cell of land where it has none. */
  readonly map: NewMap;
  /** What the model says lies where; empty when it did not say. */
  readonly plan: string;
}

const LONGEST_PLAN = 600;
const SETTLED: readonly unknown[] = ['town', 'structure'];
const NO_LAND: readonly unknown[] = ['sea', 'lake', 'river', 'void'];

/** Asks for the map that `sentence` describes. */
export function mapQuestion(sentence: string): Question<PlannedMap> {
  return {
    ...mapPrompt(MAP_SIZE),
    text: sentence,
    read: answer => {
      const planned = mapFromAnswer(answer, MAP_SIZE);
      if (!planned) return null;
      const { cols, rows, cells, looks, style } = planned.map;
      const settled = cells.findIndex(look => SETTLED.includes(looks[look]));
      const land = cells.flatMap((look, cell) => (NO_LAND.includes(looks[look]) ? [] : [cell]));
      const start = settled >= 0 ? settled : land[Math.floor(land.length / 2)] ?? 0;
      return { map: { cols, rows, cells, looks, walked: [start], ...(isPageStyleId(style) && { style }) }, plan: planned.plan.slice(0, LONGEST_PLAN) };
    },
  };
}
