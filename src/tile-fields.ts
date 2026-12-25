import type { TileProblem } from './tile-recipe.js';
import { clamp, isRecord } from './tile-values.js';

export type Raw = Readonly<Record<string, unknown>>;
type Path = TileProblem['path'];
type Report = (path: Path, message: string) => void;

/** One field of a recipe, said once: how it is read, what it is where nothing is written, and what `recipe.schema.json` says of it. Its type is {@link Read}. */
export interface Field<T> {
  /** What `raw` is; null, with what is wrong reported, where that cannot be told. */
  readonly read: (raw: unknown, path: Path, report: Report) => T | null;
  /** What it is where nothing is written; one that has neither this nor {@link isOptional} has to be there. */
  readonly absent?: T;
  readonly isOptional?: true;
  readonly schema: object;
}
export type Read<F> = F extends Field<infer T> ? T : never;

type Fields = Readonly<Record<string, Field<unknown>>>;
/** What marks a field that can be left out. */
export interface Optional {
  readonly isOptional: true;
}
type ReadAll<F extends Fields> =
  { readonly [K in keyof F as F[K] extends Optional ? never : K]: Read<F[K]> } &
  { readonly [K in keyof F as F[K] extends Optional ? K : never]?: Read<F[K]> };
/** `T` as one plain object, as an editor then shows it. */
type Plain<T> = { [K in keyof T]: T[K] } & {};

/** The most of one kind of mistake that is reported of one mapping. */
export const SHOWN_MISTAKES = 5;
const COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

const nameOf = (path: Path) => `\`${String(path.at(-1))}\``;

/** `field` with the schema's words for it: what a user writes there, in an editor. */
function said<F extends Field<unknown>>(field: F, description: string | undefined): F {
  return description === undefined ? field : { ...field, schema: { ...field.schema, description } };
}

/** `field`, which a recipe can leave out. */
export function optional<T>(field: Field<T>, description?: string): Field<T> & Optional {
  return said({ ...field, isOptional: true }, description);
}

/** `field` with its schema under `name` in the `$defs`, for one that is in the recipe more than once. */
export function named<F extends Field<unknown>>(name: string, field: F): F {
  return { ...field, schema: { $ref: `#/$defs/${name}` } };
}

/** The nearest whole number from `min` to `max`. */
export function whole(min: number, max: number, absent: number, description?: string): Field<number> {
  return said({
    absent,
    schema: { type: 'integer', minimum: min, maximum: max, default: absent },
    read: (raw, path, report) => {
      if (typeof raw !== 'number' || !Number.isFinite(raw)) {
        report(path, `${nameOf(path)} must be a number from ${min} to ${max}; ${absent} is taken.`);
        return absent;
      }
      const value = clamp(Math.round(raw), min, max);
      if (raw < min || raw > max) report(path, `${nameOf(path)} is from ${min} to ${max}; ${value} is taken.`);
      return value;
    },
  }, description);
}

/** True or false, false without a value. */
export function flag(description?: string): Field<boolean> {
  return said({
    absent: false,
    schema: { type: 'boolean', default: false },
    read: (raw, path, report) => {
      if (typeof raw !== 'boolean') report(path, `${nameOf(path)} must be true or false.`);
      return raw === true;
    },
  }, description);
}

/** Any text; anything else is as good as none. */
export function text(description?: string): Field<string> {
  return said({ absent: '', schema: {}, read: raw => (typeof raw === 'string' ? raw : '') }, description);
}

export const COLOR_SCHEMA = { type: 'string', pattern: '^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$' };

/** A colour, given as `#rrggbb` in small letters. */
export function color(description?: string): Field<string> {
  return said({
    schema: { $ref: '#/$defs/color' },
    read: (raw, path, report) => {
      if (typeof raw === 'string' && COLOR.test(raw)) {
        const digits = raw.slice(1).toLowerCase();
        return `#${digits.length === 3 ? [...digits].map(digit => digit + digit).join('') : digits}`;
      }
      report(path, `${nameOf(path)} must be a quoted colour written "#rrggbb".`);
      return null;
    },
  }, description);
}

/** One of `values`; `lost` is what is said to happen to anything else. */
export function oneOf<const T extends string>(values: readonly T[], description?: string, lost = ''): Field<T> & { readonly values: readonly T[] } {
  return said({
    values,
    schema: { enum: values },
    read: (raw, path, report) => {
      const value = values.find(candidate => candidate === raw);
      if (value === undefined) report(path, `${nameOf(path)} must be one of ${values.join(', ')}${lost}.`);
      return value ?? null;
    },
  }, description);
}

/** Up to `most` of `item`; what cannot be read is left out. */
export function list<T>(item: Field<T>, most: number, description?: string): Field<readonly T[]> {
  return said({
    absent: [],
    schema: { type: 'array', maxItems: most, items: item.schema },
    read: (raw, path, report) => {
      if (!Array.isArray(raw)) {
        report(path, `${nameOf(path)} must be a list.`);
        return [];
      }
      if (raw.length > most) report(path, `At most ${most} entries count; the rest is left out.`);
      return raw.slice(0, most).map((entry, i) => item.read(entry, [...path, i], report)).filter(entry => entry !== null);
    },
  }, description);
}

/** {@link list} that has to have one at least; without any it is null, and `none` is reported. */
export function someOf<T>(item: Field<T>, most: number, none: string, description?: string): Field<readonly T[]> {
  const { schema, read } = list(item, most, description);
  return {
    schema: { ...schema, minItems: 1 },
    read: (raw, path, report) => {
      const items = isAbsent(raw) ? [] : read(raw, path, report);
      if (items?.length) return items;
      report(path, none);
      return null;
    },
  };
}

/** A mapping with `fields`, called `what` where it is none; `unknown` is reported of every other key. Null once a field that has to be there cannot be read. */
export function mapping<const F extends Fields>(what: string, fields: F, description?: string, unknown = 'Unknown key.'): Field<Plain<ReadAll<F>>> & { readonly fields: F } {
  const entries = Object.entries(fields);
  const isNeeded = ({ absent, isOptional }: Field<unknown>) => absent === undefined && !isOptional;
  const required = entries.filter(([, field]) => isNeeded(field)).map(([key]) => key);
  return said({
    fields,
    schema: { type: 'object', additionalProperties: false, ...(required.length > 0 && { required }), properties: Object.fromEntries(entries.map(([key, { schema }]) => [key, schema])) },
    read: (raw, path, report) => {
      if (!isRecord(raw)) {
        report(path, `${what} must be a mapping.`);
        return null;
      }
      for (const key of Object.keys(raw).filter(key => !Object.hasOwn(fields, key)).slice(0, SHOWN_MISTAKES)) report([...path, key], unknown);
      const read: Record<string, unknown> = {};
      for (const [key, field] of entries) {
        const given = own(raw, key);
        const value = isAbsent(given) && !isNeeded(field) ? field.absent : field.read(given, [...path, key], report);
        if (value !== null && value !== undefined) read[key] = value;
        else if (!field.isOptional) return null;
      }
      return read as Plain<ReadAll<F>>;
    },
  }, description);
}

/** Whichever of `kinds` has the `kind` that is given; without a known one, that alone is reported. */
export function oneByKind<const M extends readonly (Field<unknown> & { readonly fields: { readonly kind: { readonly values: readonly string[] } } })[]>(what: string, kinds: M): Field<Read<M[number]>> {
  const kind = oneOf(kinds.flatMap(({ fields }) => fields.kind.values));
  return {
    schema: { type: 'object', required: ['kind'], oneOf: kinds.map(({ schema }) => schema) },
    read: (raw, path, report) => {
      if (!isRecord(raw)) {
        report(path, `${what} must be a mapping.`);
        return null;
      }
      const given = kind.read(own(raw, 'kind'), [...path, 'kind'], report);
      return kinds.find(({ fields }) => given !== null && fields.kind.values.includes(given))?.read(raw, path, report) as Read<M[number]> | undefined ?? null;
    },
  };
}

/** The value of `fields` under its own `key`, never one it inherits. */
export function own(fields: Raw, key: string): unknown {
  return Object.hasOwn(fields, key) ? fields[key] : undefined;
}

export function isAbsent(value: unknown): value is null | undefined {
  return value === undefined || value === null;
}
