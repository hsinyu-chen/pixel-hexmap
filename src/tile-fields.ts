import { clamp, isRecord } from './tile-values.js';

export type Raw = Readonly<Record<string, unknown>>;

/** One thing wrong with a recipe, at `path` inside it. */
export interface TileProblem {
  readonly path: readonly (string | number)[];
  readonly message: string;
}
type Path = TileProblem['path'];
type Report = (path: Path, message: string) => void;

/** One field of a recipe: how it is read, what it is where nothing is written, and what `recipe.schema.json` holds it to. What it is for stands in the type it is a field of. */
export interface Field<T> {
  /** What `raw` is; null, with what is wrong reported, where that cannot be told. */
  readonly read: (raw: unknown, path: Path, report: Report) => T | null;
  /** What it is where nothing is written, made anew each time; a field with neither this nor {@link Optional} has to be there. */
  readonly absent?: () => T;
  /** The words it can be, where it is one of several. */
  readonly values?: readonly T[];
  readonly schema: object;
}
/** What marks a field that can be left out. */
export interface Optional {
  readonly isOptional: true;
}
/** A field for each property of `T`, {@link Optional} where that is. */
export type FieldsOf<T> = {
  readonly [K in keyof T]-?: undefined extends T[K] ? Field<NonNullable<T[K]>> & Optional : Field<T[K]> & { readonly isOptional?: never };
};

/** The most of one kind of mistake that is reported of one mapping. */
export const SHOWN_MISTAKES = 5;
const COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

const nameOf = (path: Path) => `\`${String(path.at(-1))}\``;

/** `field`, which a recipe can leave out, and which is not there then. */
export function optional<T>(field: Field<T>): Field<T> & Optional {
  return { ...field, absent: undefined, isOptional: true };
}

/** `field` with its schema under `name` in the `$defs`, for one that is in the recipe more than once. */
export function named<F extends Field<unknown>>(name: string, field: F): F {
  return { ...field, schema: { $ref: `#/$defs/${name}` } };
}

/** The nearest whole number from `min` to `max`. */
export function whole(min: number, max: number, absent: number): Field<number> {
  return {
    absent: () => absent,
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
  };
}

/** True or false, false without a value. */
export function flag(): Field<boolean> {
  return {
    absent: () => false,
    schema: { type: 'boolean', default: false },
    read: (raw, path, report) => {
      if (typeof raw !== 'boolean') report(path, `${nameOf(path)} must be true or false.`);
      return raw === true;
    },
  };
}

/** Any text; anything else is as good as none. */
export function text(): Field<string> {
  return { absent: () => '', schema: {}, read: raw => (typeof raw === 'string' ? raw : '') };
}

export const COLOR_SCHEMA = { type: 'string', pattern: '^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$' };

/** A colour, given as `#rrggbb` in small letters. */
export function color(): Field<string> {
  return {
    schema: { $ref: '#/$defs/color' },
    read: (raw, path, report) => {
      if (typeof raw === 'string' && COLOR.test(raw)) {
        const digits = raw.slice(1).toLowerCase();
        return `#${digits.length === 3 ? [...digits].map(digit => digit + digit).join('') : digits}`;
      }
      report(path, `${nameOf(path)} must be a quoted colour written "#rrggbb".`);
      return null;
    },
  };
}

/** One of `values`; `lost` is what is said to happen to anything else. */
export function oneOf<const T extends string>(values: readonly T[], lost = ''): Field<T> {
  return {
    values,
    schema: { enum: values },
    read: (raw, path, report) => {
      const value = values.find(candidate => candidate === raw);
      if (value === undefined) report(path, `${nameOf(path)} must be one of ${values.join(', ')}${lost}.`);
      return value ?? null;
    },
  };
}

/** Up to `most` of `item`; what cannot be read is left out. */
export function list<T>(item: Field<T>, most: number): Field<readonly T[]> {
  return {
    absent: () => [],
    schema: { type: 'array', maxItems: most, items: item.schema },
    read: (raw, path, report) => {
      if (!Array.isArray(raw)) {
        report(path, `${nameOf(path)} must be a list.`);
        return [];
      }
      if (raw.length > most) report(path, `At most ${most} entries count; the rest is left out.`);
      return raw.slice(0, most).map((entry, i) => item.read(entry, [...path, i], report)).filter(entry => entry !== null);
    },
  };
}

/** {@link list} that has to have one at least; without any it is null, and `none` is reported. */
export function someOf<T>(item: Field<T>, most: number, none: string): Field<readonly T[]> {
  const { schema, read } = list(item, most);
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
export function mapping<T extends object>(what: string, fields: FieldsOf<T>, unknown = 'Unknown key.'): Field<T> & { readonly fields: FieldsOf<T> } {
  const entries = Object.entries<Field<unknown> & Partial<Optional>>(fields);
  const isNeeded = ({ absent, isOptional }: typeof entries[number][1]) => !absent && !isOptional;
  const required = entries.filter(([, field]) => isNeeded(field)).map(([key]) => key);
  return {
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
        const value = isAbsent(given) && !isNeeded(field) ? field.absent?.() : field.read(given, [...path, key], report);
        if (value !== null && value !== undefined) read[key] = value;
        else if (!field.isOptional) return null;
      }
      return read as T;
    },
  };
}

/** Whichever of `kinds` has the `kind` that is given; without a known one, that alone is reported. */
export function oneByKind<T extends { readonly kind: string }>(what: string, kinds: readonly (Field<T> & { readonly fields: { readonly kind: Field<string> } })[]): Field<T> {
  const wordsOf = ({ fields }: typeof kinds[number]) => fields.kind.values ?? [];
  const kind = oneOf(kinds.flatMap(wordsOf));
  return {
    schema: { type: 'object', required: ['kind'], oneOf: kinds.map(({ schema }) => schema) },
    read: (raw, path, report) => {
      if (!isRecord(raw)) {
        report(path, `${what} must be a mapping.`);
        return null;
      }
      const given = kind.read(own(raw, 'kind'), [...path, 'kind'], report);
      return kinds.find(one => given !== null && wordsOf(one).includes(given))?.read(raw, path, report) ?? null;
    },
  };
}

/** The value of `fields` under its own `key`, never one it inherits. */
export function own(fields: Raw, key: string): unknown {
  return Object.hasOwn(fields, key) ? fields[key] : undefined;
}

/** `fields` without `keys`; no value is read for it, as one of a getter may throw. */
export function without(fields: Raw, ...keys: readonly string[]): Raw {
  if (!keys.some(key => Object.hasOwn(fields, key))) return fields;
  return Object.defineProperties({}, Object.fromEntries(Object.entries(Object.getOwnPropertyDescriptors(fields)).filter(([key]) => !keys.includes(key))));
}

export function isAbsent(value: unknown): value is null | undefined {
  return value === undefined || value === null;
}
