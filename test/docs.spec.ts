import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Each page in English with the same one in Chinese. */
const PAGES: readonly (readonly [string, string])[] = [['README.md', 'README.zh-TW.md'], ...readdirSync('docs/en').map((page): [string, string] => [`docs/en/${page}`, `docs/zh-TW/${page}`])];
const FILES = PAGES.flat();

interface Block {
  readonly language: string;
  readonly text: string;
  /** Where the line above says it is from: a file, and the name of a region of it. */
  readonly from: string | undefined;
}

function blocksOf(page: string): Block[] {
  return [...readFileSync(page, 'utf8').matchAll(/(?:<!-- (\S+) -->\n)?```(\w*)\n([\s\S]*?)```/g)].map(([, from, language, text]) => ({ from, language, text }));
}

/** The text of `from`, `file` or `file#region`. */
function sourceOf(from: string): string {
  const [file, region] = from.split('#');
  const text = readFileSync(file, 'utf8');
  if (region === undefined) return text;
  const start = `// #region ${region}\n`;
  const at = text.indexOf(start);
  if (at < 0) throw new Error(`${file} has no region ${region}`);
  return text.slice(at + start.length, text.indexOf('// #endregion', at));
}

const proseOf = (page: string) => readFileSync(page, 'utf8').replace(/```[\s\S]*?```/g, '');

/** What a link to each section of `page` ends in, as GitHub makes it from the heading. */
function sectionsOf(page: string): string[] {
  return [...proseOf(page).matchAll(/^#+ (.+)$/gm)].map(([, heading]) => heading.toLowerCase().replace(/[^\p{L}\p{N}\- ]/gu, '').replaceAll(' ', '-'));
}

/** The files, with their sections, that `page` links to and has pictures of; none of other sites. */
function linksOf(page: string): { readonly file: string; readonly section: string | undefined }[] {
  return [...proseOf(page).matchAll(/\]\((?!https?:)([^)#]*)(?:#([^)]+))?\)|src="([^"]+)"/g)].map(([, file, section, src]) => ({ file: file === '' ? page : join(dirname(page), file ?? src), section }));
}

describe.each(FILES)('%s', page => {
  it('shows only code of the examples, which are run, as it is there', () => {
    for (const { from, text } of blocksOf(page).filter(({ language }) => language !== 'sh')) {
      expect(from, `The line above this block does not say where it is from:\n${text}`).toBeDefined();
      expect(text).toBe(sourceOf(from!));
    }
  });

  it('links to files and sections that are there', () => {
    const links = linksOf(page);
    expect(links.length).toBeGreaterThan(1);
    expect(links.filter(({ file }) => !existsSync(file))).toEqual([]);
    expect(links.filter(({ file, section }) => section !== undefined && !sectionsOf(file).includes(decodeURIComponent(section)))).toEqual([]);
  });
});

describe.each(PAGES)('%s and %s', (english, chinese) => {
  it('show the same code, and have as many sections', () => {
    expect(blocksOf(chinese)).toEqual(blocksOf(english));
    expect(sectionsOf(chinese)).toHaveLength(sectionsOf(english).length);
  });
});

it('has each guide in both languages, and in the lists of them', () => {
  const guides = readdirSync('docs/en').filter(page => page !== 'README.md');
  expect(readdirSync('docs/zh-TW').filter(page => page !== 'README.md')).toEqual(guides);
  const listed = (page: string, folder: string) => new Set(linksOf(page).map(({ file }) => file).filter(file => dirname(file) === join(folder) && !file.endsWith('README.md')));
  for (const [i, folder] of ['docs/en', 'docs/zh-TW'].entries()) {
    for (const list of [PAGES[0][i], `${folder}/README.md`]) expect(listed(list, folder), list).toEqual(new Set(guides.map(guide => join(folder, guide))));
  }
});

it('shows code of the examples on most pages', () => {
  expect(FILES.filter(page => blocksOf(page).some(({ from }) => from !== undefined)).length).toBeGreaterThan(FILES.length * 0.7);
});

it('has a changelog that links to what is there', () => {
  const links = linksOf('CHANGELOG.md');
  expect(links.filter(({ file, section }) => !existsSync(file) || (section !== undefined && !sectionsOf(file).includes(section)))).toEqual([]);
});
