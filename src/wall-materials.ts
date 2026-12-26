import type { TileGate, TileParamValues, TileRecipe, TileStrip, WrittenRecipe } from './tile-recipe.js';

/** A wall, and the gate in one, by the material: the same in every style. */
interface Built {
  readonly wall: Required<Pick<TileRecipe, 'ground' | 'strip'>>;
  readonly gate: TileGate;
}

const gate = (palette: Readonly<Record<string, string>>, rows: readonly string[]): TileGate => ({ across: { width: rows[0].length, height: rows.length, shapes: [{ kind: 'pixels', x: 0, y: 0, palette, rows }] } });

type Material = Exclude<TileParamValues['material'], 'normal'>;

const WALL_MATERIALS: Readonly<Record<Material, Built>> = {
  wood: {
    wall: { ground: { base: '#b98a4f', layers: [] }, strip: { width: 1, wall: { rises: 6, face: '#6b4526', edge: '#c99a5e', teeth: 0, fence: { posts: 6, rails: 2 } } } },
    gate: gate({ o: '#3b2413', l: '#d8ac6c', m: '#a5743f' }, [
      '.oo..........oo.',
      'olmo........olmo',
      'olmoooooooooolmo',
      'olmllllllllllmmo',
      'olmo.lo..ol.olmo',
      'olmol......lolmo',
      'olmllllllllllmmo',
      'olmoooooooooolmo',
      '.oo..........oo.',
    ]),
  },
  hedge: {
    wall: {
      ground: { base: '#4f8f45', layers: [{ pattern: 'grains', color: '#3b7436', size: 2, amount: 4 }, { pattern: 'grains', color: '#74b45c', size: 2, amount: 3 }] },
      strip: { width: 2, wall: { rises: 4, face: '#33652f', edge: '#6aa855', teeth: 0 } },
    },
    gate: gate({ o: '#1c3d1f', l: '#74b45c', m: '#4f8f45', d: '#33652f' }, [
      '....oooooooo....',
      '..oollllllmmoo..',
      '.ollllmmmmmmddo.',
      'olllmmooooommddo',
      'ollmmo....ommddo',
      'ollmmo....ommddo',
      'olmmmo....omdddo',
      'olmmmo....omdddo',
      'olmmdo....oddddo',
      'oooooo....oooooo',
    ]),
  },
  iron: {
    wall: { ground: { base: '#3d424b', layers: [] }, strip: { width: 1, wall: { rises: 8, face: '#2b2f37', edge: '#4d535e', teeth: 0, fence: { posts: 3, rails: 2 } } } },
    gate: gate({ o: '#23262d', s: '#b5aea2', d: '#857e74', i: '#3d424b' }, [
      'oooo........oooo',
      'osdo...oo...osdo',
      'osdo.oioio..osdo',
      'osdoi.i.ii.iosdo',
      'osdoi.i.ii.iosdo',
      'osdoiiiiiiiiosdo',
      'osdoi.i.ii.iosdo',
      'osdoi.i.ii.iosdo',
      'osdoi.i.ii.iosdo',
      'osdoiiiiiiiiosdo',
      'oooo........oooo',
    ]),
  },
  wire: {
    wall: { ground: { base: '#9aa3ab', layers: [] }, strip: { width: 1, wall: { rises: 7, face: '#5d4a38', edge: '#a4aeb3', teeth: 0, fence: { posts: 9, rails: 3 } } } },
    gate: gate({ o: '#2c2622', p: '#7a6350', w: '#f2efe8', r: '#c8402f' }, [
      'ooo..........ooo',
      'opo..........opo',
      'opwwrrwwrrwwrrpo',
      'opoooooooooooopo',
      'opo..........opo',
      'opo..........opo',
      'opo..........opo',
      'ooo..........ooo',
    ]),
  },
};

/** `recipe` with its wall or its gate made of the material it names. */
export function builtOf<R extends TileRecipe>({ material, ...recipe }: R & Pick<WrittenRecipe, 'material'>): TileRecipe {
  if (material === undefined || material === 'normal') return recipe;
  const { wall, gate } = WALL_MATERIALS[material];
  if (recipe.gate) return { ...recipe, gate };
  return recipe.strip?.wall ? { ...recipe, ...wall } : recipe;
}

/** What {@link builtOf} made a wall or a gate of; `normal` for one that has its own look. */
export function materialOf(strip: TileStrip | undefined, gate: TileGate | undefined): TileParamValues['material'] {
  const materials = Object.keys(WALL_MATERIALS) as Material[];
  return materials.find(name => WALL_MATERIALS[name].wall.strip === strip || WALL_MATERIALS[name].gate === gate) ?? 'normal';
}
