/** The pictures moving water goes through, over and over; the first, 0, is the map as it stands still. */
export const WATER_FRAMES = 4;

/** How far something that swings once in {@link WATER_FRAMES} is off where it is in frame 0, from -2 to 2; `phase`, from 0 to 1, is how far through its swing that is. */
export function swayed(frame: number, phase: number): number {
  const swing = (at: number) => Math.sin((at / WATER_FRAMES + phase) * Math.PI * 2);
  return swing(frame) - swing(0);
}
