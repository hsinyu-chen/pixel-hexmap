const beside = (from: string, direction: string, unit: string, distance: number) => [{ from, heading: direction === 'here' ? '' : direction, direction, said: '', unit, distance }];

/** What a model answers to `scopePrompt` for a small duchy by the sea. */
export const DUCHY_SCOPE = {
  map_of: 'Harrowgate and its land', extent: 'land', in_it: ['Harrowgate', 'Saltmouth', 'The Harrow'], plan: 'A city, its harbour and the land between them.', across: 90, unit: 'km', climate: 'temperate', age: 'Horses and carts.', style: 'medieval', ways: 'tracks', between: 'farmland', outside: [],
  lands: ['The Eastern Mountains', 'The Fields', "The Kings' Wood"], places: [{ name: 'Harrowgate', inside: [] }, { name: 'Saltmouth', inside: [] }], lakes: [], rivers: ['The Harrow'], sea: ['west'], contradictions: [],
};

/** What it answers to `worldPrompt` for that. */
export const DUCHY_ANSWER = {
  lands: [
    { name: 'The Eastern Mountains', where: beside('Harrowgate', 'east', 'km', 30), radius: 15, height: 'mountains', cover: 'bare_rock' },
    { name: 'The Fields', where: beside('Harrowgate', 'west', 'km', 25), radius: 15, height: 'flat', cover: 'mostly_fields' },
    { name: "The Kings' Wood", where: beside('The Fields', 'north', 'km', 25), radius: 12, height: 'rolling', cover: 'forest' },
  ],
  places: [
    { name: 'Harrowgate', kind: 'walled_city', about: 'A city on the river.', where: beside('Harrowgate', 'here', 'km', 0), by: 'river' },
    { name: 'Saltmouth', kind: 'town', about: 'The harbour.', where: beside('Harrowgate', 'west', 'days_on_horseback', 1), by: 'sea' },
  ],
  lakes: [],
  rivers: [{ name: 'The Harrow', through: ['The Eastern Mountains', 'Harrowgate', 'Saltmouth'], into: 'sea' }],
  outside: [],
};
