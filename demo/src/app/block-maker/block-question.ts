import type { TilePiece } from 'pixel-hexmap';
import { LOOK_PROMPTS, lookFromAnswer, lookQuestion, type LookWay } from 'pixel-hexmap/prompt';
import { readBlockLook, type BlockLook } from '../blocks';
import type { Question } from '../models/asking';

/** A look that a model made. */
export interface MadeLook {
  readonly look: BlockLook;
  /** What the model says one sees there; empty when it did not say. */
  readonly says: string;
  /** The ready-made pictures in it. */
  readonly parts: readonly TilePiece[];
}

const LONGEST_SAID = 300;

/** Asks for the look of what `sentence` describes, made in `way`, with other pictures than `partsNow`. */
export function blockQuestion(sentence: string, way: LookWay, partsNow: readonly TilePiece[]): Question<MadeLook> {
  return {
    ...LOOK_PROMPTS[way],
    text: lookQuestion({ name: sentence, partsNow }),
    read: answer => {
      const planned = lookFromAnswer(answer, way);
      const look = readBlockLook(planned?.recipe);
      if (!planned || !look) return null;
      return {
        look,
        says: planned.description.slice(0, LONGEST_SAID),
        parts: planned.recipe.props.flatMap(prop => ('part' in prop ? [prop.part] : [])),
      };
    },
  };
}
