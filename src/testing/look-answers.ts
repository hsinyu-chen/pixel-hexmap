/** Answers of Gemma 4 26B as they came, for looks of a terrain's own. */

/** 「Web hollow」 put together from parts. */
export const PARTS_ANSWER = {
  look: 'A desolate grey expanse cluttered with gnarled wood and pale, silken cocoons.',
  ground_color: '#4a4a4a',
  pattern: 'cracks',
  pattern_color: '#333333',
  liquid: false,
  height: 'middle',
  things: [
    { part: 'twisted_tree', color: '#2b2b2b', amount: 'some' },
    { part: 'spore_pod', color: '#ffffff', amount: 'many' },
    { part: 'fallen_trunk', color: '#e0e0e0', amount: 'few' },
  ],
};

/** 「岩漿地」 drawn from shapes; its second thing is as dark as the ground. */
export const SHAPES_ANSWER = {
  look: 'A cracked surface of cooling black volcanic crust with glowing magma seeping through the fissures.',
  ground_color: '#1a1a1a',
  pattern: 'cracks',
  pattern_color: '#ff4500',
  liquid: true,
  height: 'low',
  things: [
    {
      name: 'magma puddle', width: 18, height: 12, amount: 'some',
      shapes: [
        { kind: 'ellipse', x: 0, y: 4, w: 18, h: 8, color: '#ff2200', glow: true },
        { kind: 'ellipse', x: 3, y: 6, w: 12, h: 5, color: '#ffcc00', glow: true },
      ],
    },
    {
      name: 'obsidian fragment', width: 8, height: 6, amount: 'few',
      shapes: [
        { kind: 'rect', x: 0, y: 0, w: 8, h: 6, color: '#333333', glow: false },
        { kind: 'line', x: 1, y: 1, w: 2, h: 2, color: '#666666', glow: false },
      ],
    },
  ],
};
