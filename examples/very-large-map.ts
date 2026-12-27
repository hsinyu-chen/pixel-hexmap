import { worldMap } from 'pixel-hexmap/random';

const { map, places } = worldMap({ cellSize: 5, seed: 1, world: { sea: ['west'], width: 60, height: 40, places: [{ name: 'Harrowgate', at: { x: 0, y: 0 }, kind: 'city' }] } });
const settings = { map, cellSize: 5, towns: places.map(cell => ({ cell })) };

const [box, sheet] = [document.createElement('div'), document.createElement('div')];
box.style.cssText = 'width: 60rem; height: 40rem; overflow: auto';
box.append(sheet);
document.body.append(box);

// #region view
import { FILTERS, fartherSource, mapSpan, type CellSource, type PartFilter } from 'pixel-hexmap';
import { HexView } from 'pixel-hexmap/draw';
import { closerCells, closerWorld } from 'pixel-hexmap/random';

const near = closerWorld(settings);
const source: CellSource = { cols: near.cols, rows: near.rows, looks: near.looks, cellsIn: part => closerCells(near.job(part)).cells };
const five = fartherSource(source, 5);
const levels = [source, five, fartherSource(five, 3)];   // from close up to the farthest

const { width, height } = mapSpan(source);
/** Shows the map with the closest cells `side` pixels wide, or a part of a pixel. */
function zoomTo(side: number): void {
  sheet.style.width = `${width * side}px`;
  sheet.style.height = `${height * side}px`;
}

/** Darker where it is more than 6 km from the middle of the first town. */
const [{ middle }] = near.towns;
const away: PartFilter = {
  ...FILTERS.remembered,
  cells: ({ west, north, cols, rows }, level) => Uint8Array.from({ length: cols * rows }, (_, i) => {
    const by = [1, 5, 15][level];
    const [x, y] = [(west + i % cols + 0.5) * by, (north + Math.floor(i / cols) + 0.5) * by];
    return (x - middle.x) ** 2 + (y - middle.y) ** 2 > 40 ** 2 ? 1 : 0;
  }),
};

// A mark of your own on each town.
for (const town of near.towns) {
  const mark = document.createElement('div');
  mark.style.cssText = `position: absolute; left: ${town.middle.x / width * 100}%; top: ${town.middle.y / height * 100}%`;
  mark.textContent = 'Harrowgate';
  sheet.append(mark);
}

zoomTo(2);
const view = new HexView(sheet);
view.setFilters([away]);
await view.show({ levels, style: map.style, scale: map.scale });

// Once something was built there:
view.renew({ west: Math.round(middle.x), north: Math.round(middle.y), cols: 1, rows: 1 });
// #endregion

export { away, levels, view };
