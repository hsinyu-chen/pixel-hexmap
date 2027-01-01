import type { StyleId } from 'pixel-hexmap';
import type { RoomKind } from 'pixel-hexmap/rooms';

export interface ReadyHouse {
  readonly styles: readonly StyleId[];
  /** The kinds of the rooms of each floor, from the one on the ground up, and then those under it. */
  readonly floors: readonly (readonly RoomKind[])[];
  readonly cellars?: readonly (readonly RoomKind[])[];
}

const OLD = ['medieval', 'eastern', 'xianxia', 'oasis', 'western', 'gothic', 'infernal'] as const;
const STEAM = ['steampunk', 'ironfaith'] as const;
const MODERN = ['modern', 'cyberpunk', 'wasteland'] as const;
const STARS = ['space', 'colony'] as const;

/** The houses that the page comes with, each in the styles that have such a one. */
export const READY_HOUSES = {
  inn: { styles: [...OLD, ...STEAM], floors: [['hall', 'bar', 'kitchen', 'storage'], ['bedroom', 'bedroom', 'bedroom', 'bathroom']], cellars: [['storage', 'vault']] },
  manor: { styles: [...OLD, ...STEAM], floors: [['entrance', 'hall', 'dining', 'kitchen', 'study', 'library', 'bathroom'], ['bedroom', 'bedroom', 'bedroom', 'bathroom', 'armoury']], cellars: [['storage', 'cell', 'cell']] },
  temple: { styles: [...OLD, 'ironfaith'], floors: [['courtyard', 'shrine', 'study', 'bedroom', 'kitchen']] },
  smithy: { styles: [...OLD, ...STEAM], floors: [['shop', 'workshop', 'garage', 'storage'], ['bedroom', 'living']] },
  works: { styles: [...STEAM, 'wasteland'], floors: [['machines', 'workshop', 'control', 'office', 'storage', 'corridor']] },
  home: { styles: [...OLD, ...STEAM, ...MODERN], floors: [['living', 'kitchen', 'bedroom', 'bedroom', 'bathroom', 'balcony']] },
  school: { styles: [...STEAM, ...MODERN], floors: [['hall', 'classroom', 'classroom', 'classroom', 'library', 'office', 'bathroom']] },
  clinic: { styles: [...MODERN, 'colony'], floors: [['entrance', 'corridor', 'infirmary', 'laboratory', 'office', 'bathroom', 'storage']] },
  garage: { styles: MODERN, floors: [['garage', 'workshop', 'office', 'storage']] },
  station: { styles: STARS, floors: [['corridor', 'control', 'machines', 'dormitory', 'laboratory', 'infirmary', 'airlock']] },
  ship: { styles: ['space'], floors: [['control', 'corridor', 'bedroom', 'bedroom', 'dining', 'machines', 'bathroom', 'airlock'], ['storage', 'armoury', 'workshop']] },
  habitat: { styles: STARS, floors: [['living', 'kitchen', 'dormitory', 'bathroom', 'laboratory', 'storage', 'airlock']] },
} as const satisfies Record<string, ReadyHouse>;
export type ReadyHouseId = keyof typeof READY_HOUSES;
export const READY_HOUSE_IDS = Object.keys(READY_HOUSES) as readonly ReadyHouseId[];

/** What there is only where there are engines. */
const WITH_ENGINES: readonly RoomKind[] = ['machines', 'control', 'airlock'];

/** Whether a style is of a time before cars. */
export function isOld(style: StyleId): boolean {
  return [...OLD, ...STEAM].some(old => old === style);
}

/** Whether houses in a style have such a room. */
export function hasRoom(style: StyleId, kind: RoomKind): boolean {
  return !WITH_ENGINES.includes(kind) || !OLD.some(old => old === style);
}
