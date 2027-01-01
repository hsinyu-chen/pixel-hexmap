const ROOM = { count: 1, level: 'floor', floor: 1, part_of: '', through: '', beside: '', side: 'unsaid', about: '', size: 0, size_unit: 'unsaid', joins: [], exits: [], things: [] };

/** What a model can answer for the inn of the guide. */
export const INN_ANSWER = {
  rooms: [
    { ...ROOM, name: 'taproom', kind: 'hall', things: [{ name: 'round tables', what: 'table', count: 4, seat: 'chair', seats: 4, at: 'unsaid' }] },
    { ...ROOM, name: 'bar', kind: 'bar', part_of: 'taproom', beside: 'taproom', side: 'east' },
    { ...ROOM, name: 'kitchen', kind: 'kitchen' },
    { ...ROOM, name: 'office', kind: 'office', through: 'kitchen', beside: 'kitchen', side: 'back' },
    { ...ROOM, name: 'guest rooms', kind: 'bedroom', count: 2, floor: 2 },
    { ...ROOM, name: 'cellar', kind: 'storage', floor: -1, exits: [{ to: 'the old mill', by: 'tunnel' }] },
  ],
  size: 0, size_unit: 'unsaid',
};
