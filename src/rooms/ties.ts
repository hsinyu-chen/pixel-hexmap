import { isExitName, type JoinName, type RoomExit, type RoomJoin } from '../room-ways.js';
import { doorIn, type Block } from './blocks.js';

/** A room with what was told of its ways to others. */
export interface TiedRoom {
  readonly id: string | null;
  readonly joins?: readonly RoomJoin[];
  /** The one room that one gets into it from. */
  readonly inside?: string;
  readonly exits?: readonly RoomExit[];
}

/** Whether one leaves the house by a door in an outer wall, and not by a hole in the floor or in the wall in the back. */
export function isByDoor({ by }: RoomExit): boolean {
  return by === 'door' || by === 'dock';
}

/** Which rooms of a house were told to be joined, and by what, and where they lead out of it. */
export class Ties {
  private readonly joined = new Map<string, Map<string, JoinName>>();
  private readonly outer = new Map<string, string>();
  private readonly exits = new Map<string, readonly RoomExit[]>();

  /** What was told first of two rooms counts. */
  constructor(rooms: readonly TiedRoom[]) {
    for (const { id, joins = [], inside, exits = [] } of rooms) {
      if (id === null) continue;
      this.exits.set(id, exits.filter(({ to, by }, i) => isExitName(by) && exits.findIndex(other => other.to === to) === i));
      if (inside !== undefined && !this.isWithin(inside, id)) this.outer.set(id, inside);
      for (const { to, by } of joins) if (to !== id) this.join(id, to, by);
    }
    for (const [id, inside] of this.outer) this.join(id, inside, 'door');
  }

  /** Whether one goes through `outer` to get into a room, or that is it itself. A plan that somebody changed by hand may have rooms inside each other. */
  private isWithin(id: string, outer: string): boolean {
    for (let at: string | undefined = id; at !== undefined; at = this.outer.get(at)) if (at === outer) return true;
    return false;
  }

  private join(a: string, b: string, by: JoinName): void {
    for (const [from, to] of [[a, b], [b, a]]) {
      const own = this.joined.get(from) ?? new Map<string, JoinName>();
      this.joined.set(from, own);
      if (!own.has(to)) own.set(to, by);
    }
  }

  /** What was told to be between two rooms, or null. */
  between(a: string | null, b: string | null): JoinName | null {
    return a === null || b === null ? null : this.joined.get(a)?.get(b) ?? null;
  }

  /** The ways out of a room, one to each place. */
  exitsOf(id: string | null): readonly RoomExit[] {
    return (id === null ? undefined : this.exits.get(id)) ?? [];
  }

  /** The room that one gets into another from, or null for one that has no such. */
  insideOf(id: string | null): string | null {
    return id === null ? null : this.outer.get(id) ?? null;
  }

  /** Whether one gets into a room only from the one that it is inside, which has to lie beside it for that. */
  isShut(block: Block, blocks: readonly Block[]): boolean {
    const inside = this.insideOf(block.id);
    return inside !== null && blocks.some(other => other.id === inside && doorIn(block, other));
  }

  /** Whether there can be a door between two rooms: one was told, or neither is {@link isShut}. */
  canPass(a: Block, b: Block, blocks: readonly Block[]): boolean {
    return this.between(a.id, b.id) !== null || !this.isShut(a, blocks) && !this.isShut(b, blocks);
  }
}
