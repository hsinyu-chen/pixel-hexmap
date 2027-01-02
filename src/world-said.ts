import { LENGTHS } from './world-prompts.js';

/** How far off a length that is worked out can be, as a part of it: nobody says how fast one travels. With 0.25 the 60 minutes of an hour, or the 30 days of a month, would be one. */
const WORKED_OUT = { length: 0.05, travel: 0.24 } as const;
const POWERS: Readonly<Record<string, number>> = { 十: 10, 百: 100, 千: 1000, 萬: 10000 };
const BELOW_MYRIAD = '(D?千)?(〇?D?百)?(〇?D?十)?(〇?D)?';
const NUMERAL = new RegExp(`^(${BELOW_MYRIAD}萬)?${BELOW_MYRIAD}$`.replaceAll('D', '[一二三四五六七八九]'));

/** The number that a run of digits, or of Chinese or Japanese numerals, is; NaN where that is not certain, as with 1.200, 三四 and 一百二. */
function numberOf(run: string): number {
  if (/^\d/.test(run)) return /^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/.test(run) ? Number(run.replaceAll(',', '')) : NaN;
  if (run === '半') return 0.5;
  const digits = [...run].map(sign => '〇一二三四五六七八九'.indexOf(sign));
  if (run.includes('〇') && !digits.includes(-1)) return Number(digits.join(''));
  if (!NUMERAL.test(run) || /[百千萬][^〇十百千萬]$/.test(run)) return NaN;
  let [sum, last] = [0, 0];
  for (const [i, sign] of [...run].entries()) {
    if (sign === '萬') sum = (sum + last || 1) * POWERS[sign];
    else if (sign in POWERS) sum += (last || 1) * POWERS[sign];
    last = Math.max(digits[i], 0);
  }
  return sum + last;
}

/** 數十 and 十幾: some tens, and ten and some. In 里程數百二十里 the number goes on after the first signs, and 數 is the end of a word. */
const VAGUE = /[數数幾几](?:[十百千萬]+(?![〇一二三四五六七八九])|10+(?!\d))|[十百千萬0][數数幾几]/;

/** The number in the words of a setting, in digits or in Chinese or Japanese numerals; null without one, with more than one, or with one that is not definite. */
export function numberIn(words: string): number | null {
  const plain = words.normalize('NFKC').replace(/[廿两兩零万]/g, sign => ({ 廿: '二十', 零: '〇', 万: '萬' })[sign] ?? '二');
  const runs = plain.match(/\d(?:[\d.,]*\d)?|[〇一二三四五六七八九十百千萬半]+/g) ?? [];
  const number = runs.length === 1 && !VAGUE.test(plain) ? numberOf(runs[0]) : NaN;
  return Number.isNaN(number) ? null : number;
}

/** Past this a number is none that anybody can have meant, and points so far apart cannot be told from each other any more. */
const MOST_DISTANCE = 1e9;
export const isDistance = (value: unknown): value is number => typeof value === 'number' && value >= 0 && value <= MOST_DISTANCE;

/** How many hours of a day one is on the road, where nobody says it. A ship sails on through the night. */
const HOURS_A_DAY = 8;
const BY_ROAD: readonly string[] = ['days_on_foot', 'days_by_carriage', 'days_on_horseback'] satisfies (keyof typeof LENGTHS)[];
/** How many hours each of what `words` count is; 0 where that is no hours. */
const hoursEach = (words: string): number => (/時辰|时辰/.test(words) ? 2 : /小時|小时|時間|鐘頭|钟头|(?<![a-z])h(?:(?:ou)?rs?)?\b/i.test(words) ? 1 : 0);

/**
 * `distance`, or the number in the words of the setting where it is that one worked out, in kilometres or metres, with `unit` left as it was. Of hours that are
 * written as a part of a whole day and night, as 0.125 for three of them, it is the part of a day on the road.
 */
export function distanceSaid(distance: number, unit: keyof typeof LENGTHS, said: string): number {
  const number = numberIn(said);
  const hours = number !== null && BY_ROAD.includes(unit) ? number * hoursEach(said) : 0;
  if (hours > 0 && hours < 24 && Math.abs(distance * 24 - hours) < hours * WORKED_OUT.length) return hours / HOURS_A_DAY;
  const slack = /_(on|by)_/.test(unit) ? WORKED_OUT.travel : WORKED_OUT.length;
  const isWorkedOut = (far: number) => Math.abs(distance - far) < far * slack;
  return number !== null && number !== distance && [1, 1000].some(per => isWorkedOut(number * LENGTHS[unit] * per)) ? number : distance;
}
