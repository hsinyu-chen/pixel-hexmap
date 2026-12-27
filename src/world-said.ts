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
