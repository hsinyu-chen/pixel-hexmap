import type { NewMap } from './map-state';

/** A map in a file of its own: its cells one row after the other, each run of the same look as the letter of that look, from `a` on, and how many there are where that is more than one. */
export interface MapFile extends Pick<NewMap, 'cols' | 'rows'> {
  readonly looks: readonly unknown[];
  readonly runs: string;
}

export function read({ cols, rows, looks, runs }: MapFile): NewMap {
  const cells = [...runs.matchAll(/([a-z])(\d*)/g)].flatMap(([, letter, many]) => Array<number>(Number(many || 1)).fill(letter.charCodeAt(0) - 97));
  return { cols, rows, looks: looks as NewMap['looks'], cells };
}
