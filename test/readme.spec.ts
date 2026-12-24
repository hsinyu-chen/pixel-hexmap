import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const READMES = ['README.md', 'README.zh-TW.md'];

interface Block {
  readonly language: string;
  readonly text: string;
  /** Where the line above says it is from: a file, and the name of a region of it. */
  readonly from: string | undefined;
}

function blocksOf(readme: string): Block[] {
  return [...readFileSync(readme, 'utf8').matchAll(/(?:<!-- (\S+) -->\n)?```(\w*)\n([\s\S]*?)```/g)].map(([, from, language, text]) => ({ from, language, text }));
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

describe.each(READMES)('%s', readme => {
  const blocks = blocksOf(readme);
  const code = blocks.filter(({ language }) => language !== 'sh');

  it('shows only code of the examples, which are run, as it is there', () => {
    expect(code.length).toBeGreaterThan(5);
    for (const { from, text } of code) {
      expect(from, `The line above this block does not say where it is from:\n${text}`).toBeDefined();
      expect(text).toBe(sourceOf(from!));
    }
  });

  it('shows the same code as the others', () => {
    expect(blocks).toEqual(blocksOf(READMES[0]));
  });

  it('links to files that are there', () => {
    const links = [...readFileSync(readme, 'utf8').matchAll(/\]\((?!https?:|#)([^)#]+)|src="([^"]+)"/g)].map(([, link, src]) => link ?? src);
    expect(links.length).toBeGreaterThan(8);
    expect(links.filter(link => !existsSync(link))).toEqual([]);
  });
});
