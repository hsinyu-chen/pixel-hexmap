import type { NetRule } from './tile-lanes.js';
import type { Light } from './tile-lights.js';
import type { CityLook } from './tile-look.js';
import { hash, noise } from './tile-noise.js';
import { mixed, type Rgb } from './tile-pixels.js';
import type { BuildingForm } from './tile-recipe.js';
import { clamp } from './tile-values.js';

/** A building where it stands, in pixels at `TILE_SIDE` a cell: its first column, how wide it is, and the row of its foot. */
export interface Building {
  readonly x: number;
  readonly width: number;
  readonly foot: number;
  /** How high it can be without hiding what is to be seen north of it. */
  readonly room: number;
  /** How far inside the city it is, from 0 to 1. */
  readonly inside: number;
  /** Nothing is joined to its western side. */
  readonly isOpen: boolean;
}

/** The highest a building is drawn. */
export const TALLEST_BUILDING = 60;

/** Draws a pixel of a building, `i` columns east of its western side and `up` rows above its foot, which hides `share` of what is there, with what it shines in. */
export type Put = (i: number, up: number, color: Rgb, share?: number, light?: Light | null) => void;

/** How the buildings of a form are drawn, and what is between them. */
interface FormRule {
  readonly lanes: Omit<NetRule, 'way'>;
  /** They are the higher the further inside. */
  readonly rises: boolean;
  /** How far down one stands on the ground, in pixels: how close behind each other two can be. */
  readonly deep: number;
  /** Where there is less room than this to the north, none stands. */
  readonly lowest: number;
  readonly draw: (building: Building, look: CityLook, put: Put) => void;
  /** The colour of a pixel of the ground that is `ground` elsewhere. */
  readonly pave: (ground: Rgb, x: number, y: number, isLane: boolean, look: CityLook) => Rgb;
  /** How strongly such a pixel shines as it is, from 0 to 1; null where the lanes have no light. */
  readonly shining: ((x: number, y: number, isLane: boolean, look: CityLook) => number) | null;
}

const DARK: Rgb = [28, 20, 32];
const PALE: Rgb = [255, 244, 216];
/** How many pixels a storey takes. */
const STOREY = 2;
/** How large the parts of a city are that have the same half of the roofs, and the same light. */
const QUARTER = { x: 30, y: 26 } as const;
const HAZE = { x: 60, y: 50 } as const;

const SALT = { roofs: 12, dice: 400, floor: 460, haze: 3, lane: 9, speck: 14, sign: 15, light: 71 } as const;

/** The chances of one building, each asked for by a number of its own. */
type Dice = (of: number) => number;

function diceOf({ x, foot }: Building): Dice {
  return of => hash(x, foot, SALT.dice + of);
}

function pick<T>(items: readonly T[], chance: number): T {
  return items[Math.floor(chance * items.length)];
}

/** A roof for `building`: in some parts of the city more often of the first half of them, in others of the second. */
function roofOf({ x, foot }: Building, { roofs }: CityLook, dice: Dice): Rgb {
  const half = Math.ceil((roofs.length - 1) / 2);
  const isFirst = dice(3) < (hash(Math.floor(x / QUARTER.x), Math.floor(foot / QUARTER.y), SALT.roofs) < 0.45 ? 0.75 : 0.28);
  return pick(half > 0 ? (isFirst ? roofs.slice(0, half) : roofs.slice(half)) : roofs, dice(4));
}

/** What shines in its own `color`. */
const inLight = (color: Rgb, strength = 1): Light => ({ color, strength });

/** A pixel of a building, and what it shines in. */
interface Pane {
  readonly color: Rgb;
  readonly light: Light | null;
}

/** A window: lit in one of the colours for that at the `chance` of it, or dark. */
function windowOf({ windows, shines, line }: CityLook, wall: Rgb, isLit: boolean, chance: number): Pane {
  return {
    color: isLit && windows.length > 0 ? pick(windows, chance) : mixed(wall, line, 0.7),
    light: isLit && shines.length > 0 ? inLight(pick(shines, chance)) : null,
  };
}

/** How strong the outline of a building is: of some it is hardly to be seen. */
function outlineOf(dice: Dice): number {
  return 0.08 + dice(20) ** 1.3 * 0.72;
}

/** The light in the lanes at a place. */
function hazeAt({ haze }: CityLook, x: number, y: number): Rgb {
  return pick(haze, hash(Math.floor((x + y) / HAZE.x), Math.floor(y / HAZE.y), SALT.haze));
}

function drawShadow(width: number, put: Put): void {
  for (let i = 1; i <= width; i++) put(i, -1, DARK, 0.3);
}

function drawGabled(building: Building, look: CityLook, put: Put): void {
  const { width, room } = building;
  const { beams, line, scale, storeys } = look;
  const dice = diceOf(building);
  const [roof, wall, outline] = [roofOf(building, look, dice), pick(look.walls, dice(5)), outlineOf(dice)];
  const post = dice(8) < 0.55 ? beams : null;
  const pane = (i: number, up: number) => windowOf(look, wall, hash(building.x + i, building.foot - up, SALT.floor) < 0.45, dice(12));
  let high = Math.round((storeys * STOREY - 1 + Math.floor(dice(6) * 3) + (width >= 9 * scale ? 1 : 0) + (width >= 13 * scale ? 2 : 0)) * scale);
  drawShadow(width, put);
  if (dice(7) < 0.55) {
    // The gable to the front, the slopes of the roof running back from it.
    const half = (width - 1) / 2;
    let rise = Math.ceil(half * 1.25);
    let back = Math.round((2 + Math.floor(dice(9) * 3)) * scale);
    while (high + rise + back > room - 1 && high + rise + back > 6) {
      if (back > 1) back--;
      else if (rise > 2) rise--;
      else high--;
    }
    for (let i = 0; i < width; i++) {
      const eave = high + Math.round((1 - Math.abs(i - half) / half) * rise);
      const isEdge = i === 0 || i === width - 1;
      for (let up = 0; up <= eave + back; up++) {
        let color = i > half ? mixed(wall, DARK, 0.1) : wall;
        let light: Light | null = null;
        if (up > eave) color = i < half ? mixed(roof, PALE, 0.1) : mixed(roof, DARK, 0.24);
        else if (up === eave) color = mixed(roof, DARK, 0.42);
        else if (post && (up === high || isEdge)) color = post;
        else if (up % 3 === 2 && i % 2 === 1 && i < width - 1) ({ color, light } = pane(i, up));
        if (up === eave + back || i === width - 1 || (i === 0 && up > eave)) color = mixed(color, line, outline);
        put(i, up, color, 1, light);
      }
    }
  } else {
    // The ridge along the front.
    let slope = Math.round((4 + Math.floor(dice(9) * 2)) * scale);
    while (high + slope > room - 1 && high + slope > 5) {
      if (high > 3) high--;
      else slope--;
    }
    const top = high + slope;
    for (let i = 0; i < width; i++) {
      const isEdge = i === 0 || i === width - 1;
      for (let up = 0; up <= top; up++) {
        const down = top - up;
        let color = wall;
        let light: Light | null = null;
        if (down === 0) color = mixed(roof, PALE, 0.22);
        else if (down < slope) color = mixed(roof, DARK, ((i + down) % 3 === 0 ? 0.14 : 0) + down * 0.03);
        else if (post && (isEdge || i === width >> 1)) color = post;
        else if (down === slope) color = mixed(wall, DARK, 0.4);
        else if ((down - slope) % 3 === 1 && i % 2 === 1) ({ color, light } = pane(i, up));
        if (isEdge || (down === 0 && i % 5 === 4)) color = mixed(color, line, outline);
        put(i, up, color, 1, light);
      }
    }
    if (dice(10) < 0.45 && top + 1 < room) {
      const chimney = 1 + Math.floor(dice(11) * (width - 2));
      put(chimney, top + 1, line);
      put(chimney, top, mixed(wall, DARK, 0.45));
    }
  }
  if (dice(13) < 0.3 && look.signs.length > 0) {
    const sign = pick(look.signs, dice(14));
    put(width - 2, Math.min(3, high - 1), sign, 1, inLight(sign));
  }
}

/** Tiled roofs along the front, flatter towards the eaves, whose ends turn up; in some a lower one runs round under the upper storey. */
function drawCurved(building: Building, look: CityLook, put: Put): void {
  const { width, room } = building;
  const { beams, line, scale, storeys } = look;
  const dice = diceOf(building);
  const [roof, wall, outline] = [roofOf(building, look, dice), pick(look.walls, dice(5)), outlineOf(dice)];
  let high = Math.round((storeys * STOREY + Math.floor(dice(6) * 2)) * scale);
  let slope = Math.round((3 + Math.floor(dice(9) * 2) + (width >= 8 * scale ? 1 : 0) + (width >= 11 * scale ? 1 : 0)) * scale);
  const [skirt, upper] = [Math.max(2, Math.round(2 * scale)), Math.max(2, Math.round(3 * scale))];
  const isDouble = dice(7) < 0.35 && width >= 7 && high + skirt + upper + slope < room - 1;
  while (high + slope > room - 1 && high + slope > 5) {
    if (high > 2) high--;
    else slope--;
  }
  const walls = (from: number, up: number, rows: number) => {
    for (let i = from; i < width - from; i++) {
      for (let j = up; j < up + rows; j++) {
        const isPost = beams !== null && (i - from) % 4 === 0;
        const isPane = !isPost && j % 3 === 1 && i % 2 === 1;
        const { color, light } = isPane ? windowOf(look, wall, hash(building.x + i, building.foot - j, SALT.floor) < 0.45, dice(12)) : { color: isPost ? beams : wall, light: null };
        put(i, j, i > width / 2 ? mixed(color, DARK, 0.1) : color, 1, light);
      }
    }
  };
  const tiles = (up: number, rows: number, most: number) => {
    for (let j = 0; j <= rows; j++) {
      const inset = j === rows ? Math.round(most) - 1 : Math.round(Math.sqrt(j / rows) * most);
      for (let i = inset; i < width - inset; i++) {
        const isEnd = i === inset || i === width - 1 - inset;
        let color = mixed(roof, DARK, (i % 2 === 0 ? 0.14 : 0) + (i > width / 2 ? 0.1 : 0));
        if (j === 0) color = mixed(roof, DARK, 0.42);
        else if (j === rows) color = mixed(roof, PALE, 0.3);
        put(i, up + j, isEnd ? mixed(color, line, outline) : color);
      }
    }
    for (const i of [0, width - 1]) put(i, up + 1, mixed(roof, line, 0.45));
  };
  drawShadow(width, put);
  walls(1, 0, high);
  if (isDouble) {
    tiles(high, skirt, 1);
    walls(2, high + skirt + 1, upper - 1);
    high += skirt + upper;
  }
  tiles(high, slope, clamp(width / 6, 1, 3));
}

/** How far apart the lines between the solar panels of a roof are, in pixels. */
const PANEL = { across: 4, down: 3 } as const;

/** The colour of a pixel of solar panels, `i` columns from their western side and `down` rows from their top. */
function panelAt(panels: Rgb, i: number, down: number): Rgb {
  const [across, along] = [i % PANEL.across, down % PANEL.down];
  if (across === PANEL.across - 1 || along === PANEL.down - 1) return mixed(panels, DARK, 0.5);
  return along === 0 ? mixed(panels, PALE, across === 0 ? 0.5 : 0.2) : panels;
}

/** The shop that is the ground floor of a building: how many rows its sign and its glass front take, how wide its door is, and how often a building has one, and a high one. */
const SHOP = { sign: 2, glass: 3, door: 2, usual: 0.2, high: 0.8 } as const;
const LAMPLIGHT: Rgb = [255, 222, 134];
const DOOR: Rgb = [176, 228, 240];

/** The colour of a pixel of a shop, `i` columns east of its door and `up` rows above its foot: its glass front, `glass` rows high, and the band of its `sign` over that. */
function shopAt(sign: Rgb, i: number, up: number, glass: number): Rgb {
  if (up >= glass) return up === glass ? sign : mixed(sign, PALE, 0.35);
  if (i >= 0 && i < SHOP.door) return DOOR;
  if (i === -1 || i === SHOP.door) return mixed(LAMPLIGHT, DARK, 0.75);
  return up === 0 ? mixed(LAMPLIGHT, DARK, 0.35) : up === glass - 1 ? mixed(LAMPLIGHT, PALE, 0.7) : LAMPLIGHT;
}

function drawFlat(building: Building, look: CityLook, put: Put): void {
  const { width, room, isOpen } = building;
  const { line, panels, scale, shops, storeys } = look;
  const dice = diceOf(building);
  const [roof, wall] = [pick(look.roofs, dice(1) ** 1.15), pick(look.walls, dice(2))];
  const isTall = storeys > 2 && width > 6 && dice(4) < 0.05;
  const front = dice(10) < 0.75 && look.signs.length > 0 ? pick(look.signs, dice(12)) : mixed(wall, line, 0.8);
  let high = Math.round((storeys * STOREY - 1 + Math.floor(dice(3) * 3) + (isTall ? 14 + Math.floor(dice(5) * 10) : 0)) * scale);
  let deep = Math.max(panels ? 3 : 0, Math.round(look.width * 0.7) + Math.floor(dice(6) * 2));
  while (high + deep > room - 1 && high + deep > 5) {
    if (deep > 3) deep--;
    else high--;
  }
  const [glass, sign] = [SHOP.glass, SHOP.sign].map(rows => Math.max(1, Math.round(rows * scale)));
  // A shop is higher than the storey it stands for, and lifts the others.
  const lifted = Math.max(glass + sign, high + glass + sign - Math.round(STOREY * scale));
  const shop = shops.length > 0 && lifted + deep < room && dice(21) < (isTall ? SHOP.high : SHOP.usual) ? pick(shops, dice(22)) : null;
  const lift = shop ? lifted - high : 0;
  high += lift;
  const door = 1 + Math.floor(dice(23) * (width - SHOP.door - 1));
  const top = high + deep;
  const [isRibbed, isShaded, hasHatch] = [dice(7) < 0.6, dice(8) < 0.5, dice(9) < 0.3];
  const outline = isOpen ? outlineOf(dice) : 0.5;
  for (let i = 0; i < width; i++) {
    for (let up = 0; up <= top; up++) {
      const down = top - up;
      const floor = down - deep;
      let color = roof;
      let light: Light | null = null;
      if (floor < 0) {
        const isPanel = panels !== null && i > 0 && i < width - 1 && down > 0 && down < deep - 1;
        if (isPanel) color = panelAt(panels, i - 1, down - 1);
        else if (isRibbed && i % 2 === 1) color = mixed(color, DARK, 0.09);
        if (isShaded && i >= width >> 1) color = mixed(color, DARK, 0.13);
        if (!panels && hasHatch && (down === 2 || down === 3) && i >= 1 && i <= 3) color = mixed(roof, DARK, 0.35);
      } else if (shop && floor > 0 && up < glass + sign) {
        color = shopAt(shop, i - door, up, glass);
        light = inLight(color);
      }
      else if (up === 0) color = mixed(front, DARK, 0.2);
      else if (floor === 0) color = mixed(wall, DARK, 0.5);
      else if (floor % 2 === 0) color = mixed(wall, DARK, 0.05);
      else if (i % 3 === 2) color = wall;
      else ({ color, light } = windowOf(look, wall, hash(building.x + i, building.foot - up + lift, SALT.floor) < 0.3, dice(13)));
      if (i === width - 1) color = mixed(color, line, 0.45);
      if (down === 0 || (isOpen && i === 0)) color = mixed(color, line, outline);
      put(i, up, color, 1, light);
    }
  }
  if (dice(11) < 0.22 && top + 1 < room && width > 5) {
    for (const i of [2, 3]) {
      put(i, top + 1, mixed(roof, [255, 255, 255], 0.6));
      put(i, top, mixed(roof, [255, 255, 255], 0.2));
    }
  }
}

/** How high a tower is, the more so the further inside the city, with now and then one far over the others. */
function towerHeight({ inside }: Building, { storeys, scale }: CityLook, dice: Dice): number {
  const high = storeys * (0.75 + inside * STOREY) * (0.45 + dice(1) ** 2 * 1.1) * scale;
  return dice(2) < 0.14 * inside ? high * 1.6 + 8 : high;
}

function drawTower(building: Building, look: CityLook, put: Put): void {
  const { x, width, foot, room } = building;
  const { signs, line } = look;
  const dice = diceOf(building);
  const [body, roof] = [pick(look.walls, dice(3)), pick(look.roofs, dice(15))];
  const high = Math.max(4, Math.min(Math.round(towerHeight(building, look, dice)), room - 4));
  const [glow, sign, crowd] = [hazeAt(look, x, foot), pick(signs, dice(4)), 0.05 + dice(5) * 0.22];
  const shaded = width - Math.max(1, Math.floor(width * 0.35));
  const [isSlab, taper, edge] = [dice(6) < 0.35, dice(7) < 0.25 && width > 6 ? 1 : 0, dice(20) ** 1.6];
  const isPane = (i: number, down: number) => {
    if (down % 2 === 0 || i === width - 1) return false;
    if (isSlab) return hash(x, foot * 64 + down, SALT.floor) < 0.26 && hash(x + (i >> 2), foot * 64 + down, SALT.floor + 1) < 0.75;
    return i % 2 === (width > 6 ? 1 : 0) && hash(x + i, foot * 64 + down, SALT.floor + 2) < crowd;
  };
  for (let i = 0; i < width; i++) {
    for (let up = 0; up <= high + 2; up++) {
      const down = high - up;
      if (taper > 0 && down >= 0 && down < high * 0.35 && (i === 0 || i === width - 1)) continue;
      const isShaded = i >= shaded;
      let color = down < 0 ? roof : isShaded ? mixed(body, DARK, 0.35) : body;
      const haze = Math.max(0, 0.85 - up / Math.max(12, high) * 1.3);
      let light = haze > 0 && signs.length > 0 ? inLight(glow, haze) : null;
      if (isPane(i, down)) {
        const pane = windowOf(look, body, true, hash(x, foot * 64 + (down >> 2), SALT.floor + 3));
        color = mixed(color, pane.color, isShaded ? 0.4 : 0.85);
        light = pane.light && inLight(pane.light.color, isShaded ? 0.6 : 1);
      }
      color = mixed(color, glow, haze);
      if (down === -2 || i === 0) color = mixed(color, mixed(roof, [255, 255, 255], 0.5), (i === 0 ? 0.5 : 0.85) * edge);
      put(i, up, color, 1, light);
    }
  }
  if (!sign) return;
  if (dice(8) < 0.2) for (let i = taper; i < width - taper; i++) put(i, high, sign, 0.95, inLight(sign));
  if (dice(9) < 0.14 && high > 12) {
    const banner = pick(signs, dice(10));
    for (let down = 2; down < Math.min(high - 4, 12); down++) put(width - 1 - taper, high - down, banner, 0.9, inLight(banner));
  }
  if (dice(11) < 0.12 && high > 11 && width > 5) {
    const [upper, board] = [high - 3 - Math.floor(dice(12) * 4), pick(signs, dice(13))];
    for (let j = 0; j < 3; j++) {
      for (let i = 1; i < 4; i++) {
        const color = mixed(board, PALE, i === 2 && j === 1 ? 0.7 : 0.15);
        put(i, upper - j, color, 1, inLight(color));
      }
    }
  }
  if (dice(14) < 0.3 && high > 16 && high + 4 < room) {
    put(width >> 1, high + 3, mixed(roof, line, 0.3));
    const lamp = pick(signs, dice(16));
    put(width >> 1, high + 4, lamp, 1, inLight(lamp));
  }
}

/** A tower in its own dark outline, darkest at its foot: over a narrower top storey most run to a point, the others end between two pinnacles. */
function drawSpire(building: Building, look: CityLook, put: Put): void {
  const { x, width, foot, room } = building;
  const { line } = look;
  const dice = diceOf(building);
  const [wall, roof] = [pick(look.walls, dice(3)), roofOf(building, look, dice)];
  const half = (width - 1) / 2;
  const top = Math.max(6, Math.min(Math.round(towerHeight(building, look, dice)) + width, room - 2));
  const isPointed = dice(6) < 0.6;
  const eave = top - Math.min(isPointed ? Math.round(width * (1.2 + dice(7) * 0.9)) : 3, top >> 1);
  const ledge = width > 6 ? Math.round(eave * (0.55 + dice(8) * 0.25)) : eave;
  for (let up = 0; up <= top; up++) {
    // How far the storey goes to either side of the middle, its outline the last pixel of that.
    const reach = up <= ledge ? half : up <= eave || !isPointed ? half - (ledge < eave ? 1 : 0) : half * (top - up) / (top - eave);
    for (let i = 0; i < width; i++) {
      const out = Math.abs(i - half);
      if (out > reach + 0.5 || (up > eave && !isPointed && out < reach - 0.5)) continue;
      const isRoof = up > eave;
      let color = isRoof ? roof : wall;
      let light: Light | null = null;
      if (up === ledge || up === eave) color = mixed(wall, PALE, 0.3);
      else if (!isRoof && (i & 1) === 1 && (eave - up) % 5 > 2 && hash(x + i, foot * 64 + Math.floor((eave - up) / 5), SALT.floor) < 0.16) ({ color, light } = windowOf(look, wall, true, dice(12)));
      else if (i > half) color = mixed(color, DARK, 0.4);
      else if (i < half - reach + 2) color = mixed(color, PALE, 0.22);
      if (out > reach - 0.5 && (isRoof ? isPointed && reach >= 1 : true)) color = mixed(color, line, isRoof || i > half ? 0.8 : 0.45);
      put(i, up, mixed(color, line, 0.7 * Math.max(0, 1 - up / Math.max(8, eave * 0.45))), 1, light);
    }
  }
}

/** Trodden lanes, a little lighter than the ground. */
const trodden: FormRule['pave'] = (ground, x, y, isLane) => (isLane ? mixed(ground, mixed(ground, PALE, hash(x, y, SALT.lane) < 0.25 ? 0.22 : 0.11), 0.8) : ground);

/** The light at a pixel of the ground between towers: how bright the lane is, whether there is a speck of a sign, and how much of the ground both hide. */
function laneLight(x: number, y: number, isLane: boolean, { signs }: CityLook): { readonly light: number; readonly isSpeck: boolean; readonly share: number } {
  const light = isLane ? noise(x / 11, y / 11, SALT.light) : 0;
  const isSpeck = signs.length > 0 && hash(x, y, SALT.speck) < (isLane ? 0.05 + light * 0.08 : 0.02);
  return { light, isSpeck, share: isSpeck ? 0.85 : isLane ? 0.35 + light * 0.55 : 0 };
}

/** Lanes full of light, with specks of the signs in them. */
const lit: FormRule['pave'] = (ground, x, y, isLane, look) => {
  const { light, isSpeck, share } = laneLight(x, y, isLane, look);
  if (isSpeck) return mixed(ground, pick(look.signs, hash(x, y, SALT.sign)), share);
  return isLane ? mixed(ground, mixed(hazeAt(look, x, y), PALE, light * 0.2), share) : ground;
};

export const BUILDING_RULES: Readonly<Record<BuildingForm, FormRule>> = {
  gabled: { lanes: { quarter: 56, closed: 0.2, widest: 8, squares: 0.15 }, rises: false, deep: 7, lowest: 6, draw: drawGabled, pave: trodden, shining: null },
  curved: { lanes: { quarter: 56, closed: 0.2, widest: 8, squares: 0.15 }, rises: false, deep: 5, lowest: 6, draw: drawCurved, pave: trodden, shining: null },
  flat: { lanes: { quarter: 56, closed: 0.2, widest: 8, squares: 0.15 }, rises: false, deep: 7, lowest: 6, draw: drawFlat, pave: ground => ground, shining: null },
  tower: { lanes: { quarter: 72, closed: 0.25, widest: 18, squares: 0.12 }, rises: true, deep: 7, lowest: 7, draw: drawTower, pave: lit, shining: (...at) => laneLight(...at).share },
  spire: { lanes: { quarter: 72, closed: 0.25, widest: 12, squares: 0.08 }, rises: true, deep: 7, lowest: 7, draw: drawSpire, pave: ground => ground, shining: null },
};
