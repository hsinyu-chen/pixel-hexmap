import { describe, expect, it } from 'vitest';
import { numberIn } from './world-said.js';

describe('numberIn', () => {
  it.each<[string, number]>([
    ['12 miles', 12], ['about 2.5 km', 2.5], ['1,200 km', 1200], ['12,345.5 m', 12345.5], ['１２キロ', 12],
    ['八十里', 80], ['十公里', 10], ['約一百二十公里', 120], ['二百四十里', 240], ['百二十キロ', 120], ['三千里', 3000], ['一千零五里', 1005], ['一百〇二里', 102], ['一二〇公里', 120], ['廿五里', 25], ['兩百里', 200],
    ['三萬五千里', 35000], ['万里', 10000], ['十二万三千四百五十六', 123456], ['半日', 0.5], ['歩いて二日', 2], ['里程數百二十里', 120], ['公里數120', 120],
  ])('reads %s', (words, number) => expect(numberIn(words)).toBe(number));

  it.each(['', 'a day', 'ten miles', '10-12 km', '10–12 km', '3 to 5 miles', '25½ miles', '1.200 km', '1,5 km', '三四日', '十五六里', '三至五里', '一日半', '一百二里', '一半', '八十里,騎馬一日', '3萬里', '一萬萬里', '綿延數十里', '几百里', '十幾公里', '数万キロ', '数10キロ', '10数キロ', '20幾公里'])('reads nothing from %j', words => expect(numberIn(words)).toBeNull());
});
