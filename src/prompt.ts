/** What a language model draws the look of one terrain by, or lays out a map: the prompts, the schemas of its answers and the reading of them. Sending them is left to you. */
export { lookFromAnswer, type PlannedLook } from './look-answer.js';
export { EDGE_RULE, LOOK_PROMPTS, lookQuestion, type LookWay } from './look-prompts.js';
export { mapFromAnswer, type PlannedMap, type PlannedThing } from './map-answer.js';
export { STYLE_SUBJECTS, mapPrompt, type MapKind } from './map-prompts.js';
export { PLACE_SUBJECTS } from './place-subjects.js';
export { townFromAnswer, type ToldGround, type ToldQuarter, type ToldSite, type ToldTown, type ToldTownThing, type ToldWay } from './town-answer.js';
export { QUARTER_KINDS, QUARTER_ZONES, isQuarterKind, isQuarterZone, type QuarterKind, type QuarterZone } from './quarter-kinds.js';
export { ROOM_KINDS, isRoomKind, type RoomKind } from './room-kinds.js';
export { ROOM_SUBJECTS } from './room-subjects.js';
export { CROSSINGS, GROUND_SIZES, OUTS, QUARTER_SUBJECTS, REST_KINDS, TOWN_COVERS, townPrompt } from './town-prompts.js';
export { fittedScope, isTownOfMore, landRadius, scopeFromAnswer, toldFromAnswer, worldFromAnswer, worldFromTold, type Located, type PlannedPlace, type PlannedScope, type PlannedWorld, type ToldLake, type ToldLand, type ToldPlace, type ToldRiver, type ToldWorld } from './world-answer.js';
export type { KnownPoints, Relation, WhereField } from './world-where.js';
export { BETWEEN, COVERS, HEIGHTS, SCALES, SITES, SIZES, WATERS, coversOf, scopePrompt, worldPrompt, type ScaleName, type ScopedPlace, type WorldScope } from './world-prompts.js';
