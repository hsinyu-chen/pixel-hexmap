import { Injectable, computed, signal } from '@angular/core';
import { DEFAULT_STYLE, type StyleId } from 'pixel-hexmap';
import { housePlan, moveRoom, type HousePlan, type HouseRoom, type PlanPoint, type RoomKind } from 'pixel-hexmap/rooms';
import { READY_HOUSES, READY_HOUSE_IDS, type ReadyHouse, type ReadyHouseId } from './ready-houses';
import { numberOf } from './room-id';

/** With this one every house has a joke on its walls. */
const FIRST_SEED = 1;
/** How many floors a house can have above the one on the ground, and under it. */
const [MOST_UP, MOST_DOWN] = [3, 2];

/** The rooms that somebody told of, as `housePlan` takes them. */
function roomsOf({ floors }: HousePlan): readonly HouseRoom[] {
  return floors.flatMap(({ floor, rooms }) => rooms.flatMap(({ id, kind }) => (id === null ? [] : [{ id, kind, floor }])));
}

/** `rooms` with one more of a kind on a floor. */
function withRoom(rooms: readonly HouseRoom[], kind: RoomKind, floor: number): readonly HouseRoom[] {
  const last = Math.max(0, ...rooms.filter(room => room.kind === kind).map(({ id }) => numberOf(id)));
  return [...rooms, { id: `${kind} ${last + 1}`, kind, floor }];
}

/** `ids` with `id` in them or without it. */
function listed(ids: readonly string[], id: string, isIn: boolean): readonly string[] {
  return [...ids.filter(one => one !== id), ...(isIn ? [id] : [])];
}

const isIn = (id: ReadyHouseId, style: StyleId) => (READY_HOUSES[id] as ReadyHouse).styles.includes(style);

function planOf(id: ReadyHouseId, style: StyleId): HousePlan {
  const { floors, cellars = [] }: ReadyHouse = READY_HOUSES[id];
  const levels = [...floors.map((kinds, floor) => ({ floor, kinds })), ...cellars.map((kinds, i) => ({ floor: -1 - i, kinds }))];
  return housePlan({ rooms: levels.reduce<readonly HouseRoom[]>((rooms, { floor, kinds }) => kinds.reduce((all, kind) => withRoom(all, kind, floor), rooms), []), style, seed: FIRST_SEED });
}

/** The house that the page shows from inside. */
@Injectable({ providedIn: 'root' })
export class Houses {
  private readonly made = signal(planOf('inn', DEFAULT_STYLE));
  readonly plan = this.made.asReadonly();
  private readonly opened = signal<ReadyHouseId>('inn');
  /** Which of those that the page comes with it was at first. */
  readonly house = this.opened.asReadonly();
  /** Those that there are in the style of the house. */
  readonly ready = computed(() => READY_HOUSE_IDS.filter(id => isIn(id, this.plan().style)));
  private readonly level = signal(0);
  /** The floor that shows, as long as the house has it. */
  readonly floor = computed(() => {
    const floors = this.plan().floors.map(({ floor }) => floor);
    return floors.includes(this.level()) ? this.level() : floors.reduce((near, floor) => (Math.abs(floor) < Math.abs(near) ? floor : near), floors[0]);
  });
  readonly rooms = computed(() => this.plan().floors.find(({ floor }) => floor === this.floor())!.rooms);
  /** Where a room can be added: on the floors of the house, and on one more at either end. */
  readonly floorsToBuild = computed(() => {
    const floors = this.plan().floors.map(({ floor }) => floor);
    return [Math.min(...floors) - 1, ...floors, Math.max(...floors) + 1].filter(floor => floor >= -MOST_DOWN && floor <= MOST_UP);
  });

  readonly chosen = signal<string | null>(null);
  readonly here = signal<string | null>('hall 1');
  readonly hidden = signal<readonly string[]>([]);
  readonly noJokes = signal<readonly string[]>([]);
  /** A house has at least one room. */
  readonly canRemove = computed(() => roomsOf(this.plan()).length > 1);

  open(id: ReadyHouseId, style = this.plan().style): void {
    this.opened.set(id);
    this.made.set(planOf(id, style));
    this.level.set(0);
    this.chosen.set(null);
    this.here.set(null);
    this.hidden.set([]);
    this.noJokes.set([]);
  }

  goTo(floor: number): void {
    this.level.set(floor);
  }

  /** Builds the same rooms in another style, or opens another house where that has no such one. */
  setStyle(style: StyleId): void {
    if (isIn(this.house(), style)) this.made.update(before => housePlan({ rooms: roomsOf(before), before, style }));
    else this.open(READY_HOUSE_IDS.find(id => isIn(id, style))!, style);
  }

  /** Lays out the same rooms in another way. */
  another(): void {
    this.made.update(before => housePlan({ rooms: roomsOf(before), style: before.style, seed: Number(before.seed) + 1 }));
  }

  add(kind: RoomKind, floor: number): void {
    const rooms = withRoom(roomsOf(this.plan()), kind, floor);
    this.made.update(before => housePlan({ rooms, before }));
    this.level.set(floor);
    this.chosen.set(rooms[rooms.length - 1].id);
  }

  remove(id: string): void {
    this.made.update(before => housePlan({ rooms: roomsOf(before).filter(room => room.id !== id), before }));
    if (this.chosen() === id) this.chosen.set(null);
    if (this.here() === id) this.here.set(null);
    this.hide(id, false);
    this.setJokes(id, true);
  }

  move(id: string, to: PlanPoint): void {
    this.made.update(before => moveRoom(before, id, to));
  }

  hide(id: string, isHidden: boolean): void {
    this.hidden.update(hidden => listed(hidden, id, isHidden));
  }

  setJokes(id: string, hasJokes: boolean): void {
    this.noJokes.update(without => listed(without, id, !hasJokes));
  }
}
