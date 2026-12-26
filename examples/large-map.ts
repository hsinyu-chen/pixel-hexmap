import { randomMap } from 'pixel-hexmap/random';

const { map } = randomMap({ cols: 300, rows: 300, land: 'continent', seed: 'atlas' });

// #region view
import { daylight, mapSpan } from 'pixel-hexmap';
import { HexView } from 'pixel-hexmap/draw';

const [box, sheet] = [document.createElement('div'), document.createElement('div')];
box.style.cssText = 'width: 60rem; height: 40rem; overflow: auto';
box.append(sheet);   // as large as the map: the box scrolls over it
document.body.append(box);

/** Shows the map with cells `side` pixels wide. */
function zoomTo(side: number): void {
  const { width, height } = mapSpan(map);
  sheet.style.width = `${width * side}px`;
  sheet.style.height = `${height * side}px`;
}

zoomTo(24);
const view = new HexView(sheet);
view.setFilters([daylight(21)]);
view.moveWater(true);
await view.show(map);
// #endregion

view.dispose();
