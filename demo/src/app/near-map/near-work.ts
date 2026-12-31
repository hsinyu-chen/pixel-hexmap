import { cellAt, centerOf, fartherSource, mapSpan, type GridSize, type MapPart, type MapPoint, type TerrainLook } from 'pixel-hexmap';
import { closerCells, closerTown, closerWorld, type CloserWorld, type CloserWorldSettings } from 'pixel-hexmap/random';
import { Paintings, type Painting } from './paintings';

/** The cells of a part of a map, each the place of its look in those of {@link NearWorld}. */
export type Cells = Uint16Array<ArrayBuffer>;

/** How many cells of the map from close up one of each level is across, and how many of the level before it. */
export const LEVELS = [{ across: 1, by: 1 }, { across: 5, by: 5 }, { across: 15, by: 3 }] as const;
const FARTHEST = LEVELS[LEVELS.length - 1].across;

export interface NearWorld extends Pick<CloserWorld, 'cols' | 'rows' | 'towns' | 'bend'> {
  /** Each once, where a world names many of them again for each kind of land. */
  readonly looks: readonly TerrainLook[];
  /** All of the farthest level, as rough as {@link NearQuestions.rough}. */
  readonly overview: Cells;
}

/** Where the things of a town are, in the order of the settings; null for one that has no room. */
export type TownThings = Readonly<Record<'quarters' | 'grounds' | 'buildings', readonly (MapPoint | null)[]>>;

/** What a worker is asked, by its kind; `world` comes before all others. */
interface NearQuestions {
  readonly world: { readonly settings: CloserWorldSettings; readonly paintings: readonly Painting[] };
  readonly cells: { readonly part: MapPart };
  readonly town: { readonly place: number };
  /** A part with cells `across` as many, before those from close up are there: what the first map has in the middle of each. */
  readonly rough: { readonly across: number; readonly part: MapPart };
  /** A part with `by` × `by` cells of `land` in each of its own, from the parts that lie `under` it; one without cells is as `rough` has it. */
  readonly farther: { readonly land: GridSize & { readonly looks: readonly TerrainLook[] }; readonly by: number; readonly part: MapPart; readonly rough: Cells; readonly under: readonly { readonly part: MapPart; readonly cells: Cells | null }[] };
}

export interface NearAnswers {
  readonly world: NearWorld;
  readonly cells: Cells;
  readonly town: TownThings;
  readonly rough: Cells;
  readonly farther: Cells;
}

export type NearKind = keyof NearAnswers;
export type NearQuestion<K extends NearKind = NearKind> = { readonly [P in K]: { readonly kind: P } & NearQuestions[P] }[K];
export type NearReply = { readonly answer: NearAnswers[NearKind] } | { readonly error: unknown };

/** Answers questions about one world. */
export class NearWork {
  private world: CloserWorld | null = null;
  private paintings: Paintings | null = null;
  /** For each look of the world its place among those that are each there once. */
  private places: readonly number[] = [];
  private first: GridSize & { readonly cells: Cells } = { cols: 0, rows: 0, cells: new Uint16Array() };

  async answer(question: NearQuestion): Promise<NearAnswers[NearKind]> {
    if (question.kind === 'world') return this.begin(question);
    if (question.kind === 'farther') return farther(question);
    if (!this.world || !this.paintings) throw new Error('There is no world yet.');
    switch (question.kind) {
      case 'cells': {
        const cells = Uint16Array.from(closerCells(this.world.job(question.part)).cells, look => this.places[look]);
        this.paintings.layOver(question.part, cells);
        return cells;
      }
      case 'rough': return this.rough(this.world, question.across, question.part);
      case 'town': {
        const { place } = question;
        const { quarters, grounds, buildings } = closerTown(this.world.townJob(place));
        const made = (things: typeof quarters) => things.map(thing => thing && thing.at);
        return {
          quarters: this.paintings.spotsOf(place, 'quarters') ?? made(quarters), grounds: this.paintings.spotsOf(place, 'grounds') ?? made(grounds),
          buildings: this.paintings.spotsOf(place, 'buildings') ?? made(buildings),
        };
      }
    }
  }

  private begin({ settings, paintings }: NearQuestion<'world'>): NearWorld {
    const world = this.world = closerWorld(settings);
    const { cols, rows, towns, bend } = world;
    const { map } = settings;
    const names = [...new Set([...world.looks, ...paintings.flatMap(painting => Object.values(painting.looks))].map(look => JSON.stringify(look)))];
    const placeOf = (look: TerrainLook) => names.indexOf(JSON.stringify(look));
    this.places = world.looks.map(placeOf);
    this.paintings = new Paintings(world, paintings, placeOf);
    const looks = names.map(name => JSON.parse(name) as TerrainLook);
    const firstPlaces = map.looks.map(placeOf);
    this.first = { cols: map.cols, rows: map.rows, cells: Uint16Array.from(map.cells, look => firstPlaces[look]) };
    return { cols, rows, looks, towns, bend, overview: this.rough(world, FARTHEST, { west: 0, north: 0, cols: Math.ceil(cols / FARTHEST), rows: Math.ceil(rows / FARTHEST) }) };
  }

  private rough(world: CloserWorld, across: number, part: MapPart): Cells {
    const { cols, rows } = world;
    const { width, height } = mapSpan(this.first);
    const middleOf = (at: number, end: number) => Math.min(at * across + (across - 1) / 2, end - 1);
    const inside = (at: number, end: number) => Math.min(Math.max(at, 0), end - 1e-6);
    return Uint16Array.from({ length: part.cols * part.rows }, (_, i) => {
      const [col, row] = [middleOf(part.west + i % part.cols, cols), middleOf(part.north + Math.floor(i / part.cols), rows)];
      const { x, y } = world.farther(centerOf({ cols, rows }, row * cols + col));
      return this.first.cells[cellAt(this.first, { x: inside(x, width), y: inside(y, height) })!];
    });
  }
}

async function farther({ land, by, part, rough, under }: NearQuestion<'farther'>): Promise<Cells> {
  const cellsIn = (asked: MapPart) => under.find(one => one.part.west === asked.west && one.part.north === asked.north)?.cells ?? closeUp(rough, part, by, asked);
  return Uint16Array.from(await fartherSource({ ...land, cellsIn }, by).cellsIn(part));
}

/** The cells `far` has on `part`, as they are on `asked` with `by` × `by` for each. Off `part` it goes on as it is at the edge. */
function closeUp(far: Cells, part: MapPart, by: number, asked: MapPart): Cells {
  const within = (at: number, from: number, count: number) => Math.min(Math.max(Math.floor(at / by) - from, 0), count - 1);
  return Uint16Array.from({ length: asked.cols * asked.rows }, (_, i) =>
    far[within(asked.north + Math.floor(i / asked.cols), part.north, part.rows) * part.cols + within(asked.west + i % asked.cols, part.west, part.cols)]);
}
