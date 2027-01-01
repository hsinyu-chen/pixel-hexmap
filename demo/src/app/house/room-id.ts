/** Which of its kind a room is: its id is its kind with a number. */
export function numberOf(id: string): number {
  return Number(id.split(' ')[1]);
}
