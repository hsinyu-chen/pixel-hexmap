/** How many characters of a line the editor shows. */
const WIDTH = 50;

/** `value` as JSON that is short to read: fields share a line where they fit on it, and the rows of a picture stand under each other. */
export function written(value: unknown, indent = ''): string {
  if (typeof value !== 'object' || value === null) return JSON.stringify(value);
  const line = inOneLine(value);
  if (!holdsPicture(value) && indent.length + line.length <= WIDTH) return line;
  const inner = `${indent}  `;
  if (Array.isArray(value)) return `[\n${value.map(item => inner + written(item, inner)).join(',\n')}\n${indent}]`;
  const lines = packed(Object.entries(value).map(([key, field]) => `${JSON.stringify(key)}: ${written(field, inner)}`), WIDTH - inner.length);
  const isFlat = Object.values(value).every(field => typeof field !== 'object');
  return isFlat ? `{ ${lines.join(`,\n${inner}`)} }` : `{\n${lines.map(one => inner + one).join(',\n')}\n${indent}}`;
}

/** `fields` in lines of up to `width` characters; one of several lines has them for itself. */
function packed(fields: readonly string[], width: number): string[] {
  const lines: string[] = [];
  for (const field of fields) {
    const last = lines[lines.length - 1];
    const joined = `${last}, ${field}`;
    if (last !== undefined && !joined.includes('\n') && joined.length < width) lines[lines.length - 1] = joined;
    else lines.push(field);
  }
  return lines;
}

function inOneLine(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(inOneLine).join(', ')}]`;
  if (typeof value !== 'object' || value === null) return JSON.stringify(value);
  return `{ ${Object.entries(value).map(([key, field]) => `${JSON.stringify(key)}: ${inOneLine(field)}`).join(', ')} }`;
}

/** Whether the rows of a picture, whose pixels only show under each other, are in `value`. */
function holdsPicture(value: object): boolean {
  if (Array.isArray(value) && value.length > 1 && value.every(item => typeof item === 'string')) return true;
  return Object.values(value).some(field => typeof field === 'object' && field !== null && holdsPicture(field));
}
