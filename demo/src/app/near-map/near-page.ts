import type { HexMap, TerrainLook } from 'pixel-hexmap';
import type { NewMap } from '../map-state';
import type { NearPlan } from '../ready-maps';
import type { NearCrew } from './near-maps';
import { NearWork, type NearQuestion, type NearReply } from './near-work';

const LOOKS: readonly TerrainLook[] = ['sea', 'beach', 'grass', 'forest', 'city'];
const MAP: HexMap = {
  cols: 12, rows: 10, looks: LOOKS, style: 'medieval',
  cells: ['001222222222', '001222233222', '000122333222', '001222233222', '001224222222', '000122222222', '001222222332', '001222223332', '011222222222', '012222222222'].flatMap(row => [...row].map(Number)),
};
const TOWN = 53;

/** A country with one town, small enough to be made in a spec: 2 × 2 parts from close up. */
export const SMALL_COUNTRY: NewMap & { readonly near: NearPlan } = {
  ...MAP,
  style: 'medieval',
  near: {
    settings: { map: MAP, cellSize: 5, towns: [{ cell: TOWN, quarters: [{ at: { x: -0.6, y: 0 }, look: 'city' }, { at: { x: 0.5, y: 0.2 }, look: 'city' }], buildings: [{ at: { x: 0, y: -0.3 }, look: { kind: 'structure', size: 'large' } }] }] },
    places: [
      { cell: TOWN, town: 0, name: { en: 'Town', 'zh-TW': '城' }, quarters: [{ name: { en: 'Old quarter', 'zh-TW': '舊區' } }, {}], buildings: [{ name: { en: 'Tower', 'zh-TW': '塔' } }] },
      { cell: 19, name: { en: 'Wood', 'zh-TW': '林' } },
    ],
  },
};

/** A worker for a map from close up that does its work here, on copies of what it is told. */
export class MakerHere extends EventTarget implements Worker {
  onmessage: ((event: MessageEvent<NearReply>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror = null;
  isEnded = false;
  readonly asked: NearQuestion[] = [];
  isBusy = false;
  /** What comes of a question: an answer, the loss of the worker, or nothing. */
  fateOf: (question: NearQuestion) => 'answer' | 'loss' | 'nothing' = () => 'answer';
  private readonly work = new NearWork();

  postMessage(question: NearQuestion): void {
    this.asked.push(question);
    this.isBusy = true;
    const copy = structuredClone(question);
    setTimeout(() => {
      if (this.isEnded) return;
      const fate = this.fateOf(copy);
      if (fate === 'loss') return this.lose();
      if (fate === 'nothing') return;
      const reply = (data: NearReply) => {
        this.isBusy = false;
        this.onmessage?.({ data: structuredClone(data) } as MessageEvent<NearReply>);
      };
      this.work.answer(copy).then(answer => reply({ answer }), (error: unknown) => reply({ error }));
    });
  }

  /** Stops as one without memory does. */
  lose(): void {
    this.onerror?.(new ErrorEvent('error', { message: 'out of memory', cancelable: true }));
  }

  terminate(): void {
    this.isEnded = true;
  }
}

/** Who makes a map from close up in a spec; `started` are its workers so far. */
export function crewHere(): NearCrew & { readonly started: MakerHere[] } {
  const started: MakerHere[] = [];
  return {
    makers: 1, painters: 1, started,
    startMaker: () => {
      const maker = new MakerHere();
      started.push(maker);
      return maker;
    },
  };
}
