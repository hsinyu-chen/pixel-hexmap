/** What a language model draws the look of one terrain by, or lays out a map: the prompts, the schemas of its answers and the reading of them. Sending them is left to you. */
export { lookFromAnswer, type PlannedLook } from './look-answer.js';
export { EDGE_RULE, LOOK_PROMPTS, lookQuestion, type LookWay } from './look-prompts.js';
export { mapFromAnswer, type PlannedMap, type PlannedThing } from './map-answer.js';
export { mapPrompt, type MapKind } from './map-prompts.js';
export { PLACE_SUBJECTS } from './place-subjects.js';
