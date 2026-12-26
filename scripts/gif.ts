import { writeFileSync } from 'node:fs';
import gifenc from 'gifenc';
import type { Pixels } from 'pixel-hexmap/draw';

const { GIFEncoder, applyPalette, quantize } = gifenc;

/**
 * Writes `scenes` one after the other as a GIF that goes on without an end, each frame for `ms`. Each scene has 255 colours of its own, chosen for all of its frames
 * together, so that what stands still in it does not flicker.
 */
export function saveGif(file: string, scenes: readonly (readonly Pixels[])[], ms: number): void {
  const gif = GIFEncoder();
  for (const frames of scenes) {
    const [{ width, height }] = frames;
    const all = new Uint8ClampedArray(width * height * 4 * frames.length);
    frames.forEach(({ data }, i) => all.set(data, i * data.length));
    const palette = quantize(all, 255);
    const same = palette.length;
    palette.push([0, 0, 0]);
    let before: Uint8Array | null = null;
    for (const { data } of frames) {
      const colors = applyPalette(data, palette.slice(0, same));
      const shown = before;
      gif.writeFrame(shown ? colors.map((color, at) => (color === shown[at] ? same : color)) : colors, width, height, { palette, delay: ms, dispose: 1, transparent: true, transparentIndex: same });
      before = colors;
    }
  }
  gif.finish();
  writeFileSync(file, gif.bytes());
  console.log(file);
}
