// Moving water is only to be had from what the package keeps to itself, so all here is of the built one.
import { daylight, type StyleId } from '../dist/index.js';
import { hexScene, type Pixels } from '../dist/draw.js';
import { litScene, wholeBox, type HexScene } from '../dist/hex-scene.js';
import { areLitBy, shownFilters } from '../dist/map-filter.js';
import { applyFilters } from '../dist/tile-filter.js';
import { Land } from '../dist/tile-land.js';
import { mapPainter, waterPainter } from '../dist/tile-paint.js';
import { ISLAND } from '../examples/maps.ts';
import { saveGif } from './gif.ts';
import { Sheet } from './sheet.ts';

const STYLES: readonly StyleId[] = ['oasis', 'xianxia', 'medieval', 'cyberpunk'];
/** How far a slice leans, in pixels to the side for each one down. */
const SLANT = 0.3;
/** The times of day it is seen at. */
const HOURS = [6.5, 12, 18.5, 22];
const FRAMES_AN_HOUR = 6;
const FRAME_MS = 300;

/** The island in slanted slices, each in another style, from dawn to night, with moving water. */
export function hero(): void {
  const painted = (scene: HexScene) => {
    const [land, box] = [new Land(scene), wholeBox(scene)];
    return { ...mapPainter(land)(box), waves: [null, ...waterPainter(land)(box) ?? []] };
  };
  const slices = STYLES.map(style => {
    const scene = hexScene({ ...ISLAND, style });
    const [day, lit] = [painted(scene), litScene(scene)];
    return { day, lit: lit === scene ? day : painted(lit) };
  });
  const { width, height } = slices[0].day.picture;
  const sliceOf = (x: number, y: number) => Math.min(slices.length - 1, Math.max(0, Math.floor((x + (y - height / 2) * SLANT) / width * slices.length)));
  const frameAt = (hour: number, frame: number): Pixels => {
    const over = shownFilters([daylight(hour)]);
    const sheet = new Sheet(width, height);
    slices.forEach(({ day, lit }, i) => {
      const { picture, waves, ...guides } = areLitBy(over) ? lit : day;
      const slice = { width, height, data: picture.data.slice() };
      const wave = waves[frame % waves.length];
      if (wave) for (let at = 0; at < wave.data.length; at += 4) if (wave.data[at + 3] > 0) slice.data.set(wave.data.subarray(at, at + 4), at);
      applyFilters(slice, guides, over, () => null);
      sheet.lay(slice, 0, 0, 1, (x, y) => sliceOf(x, y) === i && sliceOf(x + 2, y) === i);
    });
    return sheet.pixels;
  };
  saveGif('docs/hero.gif', HOURS.map(hour => Array.from({ length: FRAMES_AN_HOUR }, (_, frame) => frameAt(hour, frame))), FRAME_MS);
}
