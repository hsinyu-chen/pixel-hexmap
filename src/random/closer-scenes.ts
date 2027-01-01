import { standsEast } from '../hex-layout.js';
import type { QuarterKind } from '../quarter-kinds.js';
import { recalled } from '../tile-values.js';
import type { Spot } from './closer-drawn.js';
import type { Slot } from './closer-looks.js';

/** What the letters of a group of buildings stand for. */
const LETTERS = {
  a: 'grass', t: 'forest', l: 'lake', b: 'barren', r: 'road',
  c: 'warm', e: 'works', g: 'villas', h: 'grand', k: 'slums', o: 'slated', q: 'manor', u: 'blocks', x: 'rows', y: 'gabled', z: 'alleys',
  m: 'market', n: 'inn', s: 'shop', w: 'warehouse',
  A: 'arena', B: 'barracks', C: 'academy', D: 'traders', F: 'keep', H: 'townhall', K: 'cathedral', L: 'library', M: 'monument', O: 'palace', P: 'pavilion', S: 'stable', T: 'temple', W: 'tower', Y: 'factory', Z: 'station',
  '#': 'wall', '+': 'road', G: 'gate',
} as const satisfies Readonly<Record<string, Slot>>;
type Letter = keyof typeof LETTERS;
/** The letter of the main building in the rows of a {@link Scene}, those of a door, and that of a cell that stays as it is. */
const [MAIN, DOORS, NONE] = ['@', '+G', '.'];

/** A group of buildings as it can lie in a quarter: a hexagon of cells in rows from the north, with one main building and one door at the edge. */
export interface Scene {
  readonly main: Letter;
  readonly rows: readonly string[];
}

/** A cell of a group, by how many rows south and how many halves of a column east of its middle it is. */
export interface SceneCell {
  readonly down: number;
  readonly half: number;
  readonly slot: Slot;
  readonly isMain: boolean;
  readonly isDoor: boolean;
}

/** The groups that a kind of quarter has: large ones, 9 or 11 cells across, and small ones, 7. */
export interface Scenes {
  readonly large: readonly Scene[];
  readonly small: readonly Scene[];
}

const scene = (main: Letter, rows: string): Scene => ({ main, rows: rows.split(' ') });

export const SCENES: Readonly<Partial<Record<QuarterKind, Scenes>>> = {
  learning: {
    large: [
      scene('C', '.tttt. toottoo toaaaaot tooa@aoot oLaarraaKo oaaarMraaao oWaarraaPo oyaaraayo tLaarayt .oorot. ..+t..'),
      scene('L', '.tyt. tCaaCt yaa@aay yaarraay tCarrllat yaarllat yCaraCt .yartt ..+..'),
    ],
    small: [
      scene('C', '.tt. oaaat oa@aLt yaaraat yaarao .orat .+t.'),
      scene('C', '.oot oaaao oallao oall@at oaarat .oryt .+y.'),
      scene('L', '.Ct. taaay ya@aaC yaarraa tCaray .tart ..+.'),
      scene('L', '.to. oaaCt taaaat oaa@ray yCarrt oarat .+t.'),
    ],
  },
  government: {
    large: [
      scene('O', '.tttt. thhhhht tahh@hat taarrraat hallrrllah hallrMrllah hallrrllah taaarraat tHhrrhHt .hhrrh. ..h+..'),
      scene('O', '###### #ttatt# #thhhht# #tah@hat# #aaarraaa# #PaarrraaP# #allrrlla# #allrlla# #taarat# #harah# ##G###'),
      scene('H', '.hhh. hhhhht hhr@rhh hrrrrrrh hrrrMrrrD hrrrrrrh haarrth .hhrh. ..+h.'),
    ],
    small: [
      scene('H', '.hh. hh@hh hrrrrh hrrMrrh trrrrt .hrrh .h+.'),
      scene('O', '.tt. thhht th@hht taraaat harlah .raht .+..'),
      scene('H', '.hoh hhaah o@rMah hrrraao haarrh .hhrt ..+.'),
      scene('H', '.th. thDht harrah hrr@rrh harrMt thrrt .+h.'),
    ],
  },
  temples: {
    large: [
      scene('K', '.ttt. taaatt taa@aat haarraah haarMraaT hPaarrat ttaratt .tarth ..+t.'),
      scene('T', '.tttt. ttaaatt taaa@aat hPaarraPt haaaarraah tallarrllat haaaarraah ttaarraMt .thrrht. ..hrh.. ..+...'),
    ],
    small: [
      scene('T', '.tt. taaat ha@aat haaraah taarat .trht .+h.'),
      scene('K', '.hh. haaah ha@ahh hrrrrat hrMrrh .hrrh .h+.'),
      scene('T', '.ttt ttaat tlaa@t tllaraa taaarh .hart ..+.'),
      scene('T', '.th. taaht hPa@at haarrat tMarah thart .+t.'),
    ],
  },
  military: {
    large: [
      scene('F', '##### #BbbS# #bbbbb# #Bbb@bb# #ubbbbbb# #ubbbbS# #ubbbB# #ubbS# ##G##'),
      scene('F', '.ttt. tuuuut BbbbbbB ubbbbbbu ubbB@bbbu uubbbbuu SbbbbbS .ubbu. ..+..'),
    ],
    small: [
      scene('F', '#### #BbS# #bbbb# #bb@bb# #bbbb# #ubB# #G##'),
      scene('B', '.tt. uuuuu bbbbbb ubb@bbS ubbbbu .ubbu .+u.'),
      scene('F', '.ttt tbbbt ub@bbt ubbbbSt Bbbbbu ubbu. .+u.'),
      scene('F', '.uu. uSbbu ubb@bt ubbbbbt uBbbtt ubbBu .+u.'),
    ],
  },
  market: {
    large: [
      scene('m', '.cccc. ccsnscc csrrrrnc crmrmrrsc srrrrrmrrc crmrr@rrmrs crrmrrrrrc nrmrrmrrc crrrmrrc .csrrnc ..c+..'),
      scene('m', '.ccc. ccsrrc crrmrrc crmr@rrn srrrrrmrc crmrmrrc cnrrrsc .crrcc ..+c.'),
    ],
    small: [
      scene('m', '.cc. csrnc crrmrc srm@rrc crrrrs crrmc .+c.'),
      scene('m', '.sc. crrrc nrmrrc crr@rmc cmrrrs .crrc .c+.'),
      scene('m', '.cnc crrrc crmrms cr@rrrc smrmrc crrrc ..+.'),
      scene('m', '.nc. crmrc crrrrs cmr@rmc srrrrc cmrsc .+c.'),
    ],
  },
  shops: {
    large: [
      scene('D', '.hhh. hhh@hh hsrrrsh hhrrrrrh hrrrMrrsh hsrrrrhh hhrrrsh .hhrhh ..+h.'),
      scene('D', '..hhh. .hhshh. hsrrrhhh hhrrMrrsh hh@rrrrhhh hhhsrrhrrhh hyhsrhhrsh hyhhrshhh .yysrhhy ..yhrsh ...+h.'),
    ],
    small: [
      scene('D', '.hh. hsrhh hrrrrh hrr@rsh hsrrrh .hrsh .h+.'),
      scene('D', '.yh. yhrsh hsrrhh hh@rrhy yhsrsh .hrhh .+h.'),
      scene('D', '.hh. hh@hh hsrrrh hrrtrsh hrrrrh hsrhh .+..'),
      scene('D', '.hh. hrrsh hrMrrh sr@rrhh hsrrsh hhrrh ..+.'),
    ],
  },
  pleasure: {
    large: [
      scene('A', '.tct. cnrrnc crrtrrn ntrrrrtc crrr@rrrt trrrrrsn cnrtrPt .crrnc ..+c.'),
      scene('P', '.tntt. tnaaant caallaat nalllllan callllaaan talllaa@aac naalaarant caaaraanc .tnarant ..cnrc. ...+..'),
    ],
    small: [
      scene('A', '.cn. crrrc nrrrrn crr@rrc trrrnc .nrrc .c+.'),
      scene('P', '.tt. ntaat taalat na@llan taarac .narn ..+.'),
      scene('n', '.cnc ncrnc cnrrcn c@rrnsc cnrrnc .crnc .+c.'),
      scene('A', '.nc. cttrc narrrn crr@rtn ctrrac nrrtc .+n.'),
    ],
  },
  works: {
    large: [
      scene('Y', '.eee. ebYbbe ebbbbYe Ybb@bbbe ebbbbbbww ebYbbbbe eebbbwe .ebbee ..+e.'),
      scene('Y', '.eeee. eYbYbee ebbbbbbe Ybbbbbbbe ebbbr@bbYe xxbwbrbbYee xxbwbrbbbe kxxbrbwwe kkxbrbee .kkrbe. ..k+..'),
    ],
    small: [
      scene('Y', '.ee. eYbbe ebb@be ebbbbbw Ybbbwe .ebbe .+e.'),
      scene('Y', '.ke. kbbwe ebbbbw e@bbbbk ebbbYk .ebbk .k+.'),
      scene('Y', '.eYe ebbbe kbbbbY kkbb@be kbwbbe ebbbe ..+.'),
      scene('Y', '.ek. eYbbe kbbbwe ebb@bbe eYbbbe kbbwe .+e.'),
    ],
  },
  harbour: {
    large: [
      scene('w', '.xwx. wrrrrx xrwrrrx krrrrwrn kxwr@rrkx xrrrrrrw xwrrwrk .xrrnk ..+k.'),
      scene('w', '.xwx. wrrrrx xrllrrw krlllrrx nrrlllr@x xwrllrrk xxrrrwk .xrrkk ..+k.'),
    ],
    small: [
      scene('w', '.kx. wrrxk xrrrrw krr@rrk krrrwx .xrrk .+x.'),
      scene('w', '.kw. krrrx wr@wrx xrrrrrk kxwrrx .krrn ..+.'),
      scene('w', '.xn. wrrrx xrrrwk krr@rrx wrrrrx .xwrk ..+.'),
      scene('w', '.wx. xrrwk krrrrw xrr@rnx wrrrrk krwrx .+x.'),
    ],
  },
  station: {
    large: [
      scene('Z', '.xxx. xxwwxx xwr@rwx nrrrrrrn xrrrMrrrx Srrrrrrn bSrrrnx .brrcx ..+x.'),
      scene('Z', '.xxxx. xwwbbwx xbbbbbwx xbbwwbrnx Sbbbrr@rrx Sbbbrrrrrnx xSbbrrrrnx xxbSrrrnx .xxrrrnx ..xrrx. ...+x.'),
    ],
    small: [
      scene('Z', '.xx. xr@rx nrrrrx xrrrrSb Srrrrn .xrrx .+x.'),
      scene('S', '.xc. xnrrx xbbrrx wb@brrx xbbrrn .xbrx ..+.'),
      scene('Z', '.wx. wbbbx xbbrrn Sbr@rrx xbrrrn .xrrx .+x.'),
      scene('Z', '.nx. xrrrn xrrrMx wbb@rrx Sbbrrn xbbrx ..+.'),
    ],
  },
  gardens: {
    large: [
      scene('P', '.tttt. ttaaatt taaaaaat taalllaat taallllaat ttalllll@at taaallaaat tqaaaaaat tgaaraat .ttart. ...+..'),
      scene('P', '.ttt. taaaat taa@aat tatrrtat taarMraat tatrrtat taaraat .tarat ..+..'),
    ],
    small: [
      scene('P', '.tt. taaat tlla@t tlllaat tallat .taat .t+.'),
      scene('P', '.ttt taatt ta@aat tttaaat taMaat .tart ..+.'),
      scene('P', '.ttt tqaat taalat ta@llaa taaaat .taqt .+t.'),
      scene('P', '.tt. taMat taaaat tlla@at tllaat ttaat .+t.'),
    ],
  },
  fine: {
    large: [
      scene('q', '.tgt. ga@aqt taaaaag qaallaat taallllaq gaalllag taraatq .gratt .+g..'),
      scene('q', '.tttt. tttattt gtaa@atg qaaarraag tgaaarataq taqatrtaqag tagtartgat qaatrtaaq tagtrqag .gqrtg. ..g+..'),
    ],
    small: [
      scene('q', '.tg. gaaat ta@aaq gallaat qallaa .gaat .+t.'),
      scene('q', '.hh. hhahh haa@ah hhallah taallt .aaat ..+.'),
      scene('q', '.qtg taaat qallaq ga@laat taaaag .qaat ..+.'),
      scene('q', '.tq. taaat gaat@g taaltaq gallat qaaat .+g.'),
    ],
  },
  old: {
    large: [
      scene('W', '.zzz. zzrzzz zrrzzrz zzr@rrzz zrrrrzrzn zzrMrrrz zrzrrzz .zrzzz ..+z.'),
      scene('W', '.zzzz. zzzrzzz zzrrzzzz zzrzzrrzz zrrrrrrrzz zrzr@rrzrnz zzrrrMrzzz zrzzrrzrz zzzrzrrz .zzrzzz ..z+..'),
    ],
    small: [
      scene('W', '.zz. zrrzz zz@rrz zrrrzrz zzrzzz zzrzz .+z.'),
      scene('W', '.zz. nzrzz zrrrzz zrMrr@z zrrrrz .zzrz ..+.'),
      scene('W', '.zzz zzrzz zrr@rz zrtrrzz zzrrzz .zrzz .+z.'),
      scene('W', '.zz. zzrzz nrrrzz zzr@rzz zrrrMz zzrrz .+z.'),
    ],
  },
};

/** The ways that a group can lie: as it is written, turned over from left to right, from top to bottom, and both. */
export const TURNS = [0, 1, 2, 3];

/** The cells of a group that lies in one of the {@link TURNS}. */
export function cellsOf(scene: Scene, turn: number): readonly SceneCell[] {
  return cellsInTurns(scene)[turn];
}

const cellsInTurns = recalled(Infinity, ({ main, rows }: Scene) => TURNS.map((turn): readonly SceneCell[] => {
  const middle = (rows.length - 1) / 2;
  const [east, south] = [turn % 2 === 0 ? 1 : -1, turn < 2 ? 1 : -1];
  return rows.flatMap((row, i) => [...row].flatMap((letter, j): SceneCell[] => (letter === NONE ? [] : [{
    down: (i - middle) * south, half: (2 * j - row.length + 1) * east, slot: LETTERS[letter === MAIN ? main : letter as Letter], isMain: letter === MAIN, isDoor: DOORS.includes(letter),
  }])));
}));

/** The column and the row of a cell of a group whose middle is in those of `at`. */
export function spotIn([col, row]: Spot, { down, half }: Pick<SceneCell, 'down' | 'half'>): Spot {
  return [col + (half + Number(standsEast(row)) - Number(standsEast(row + down))) / 2, row + down];
}
