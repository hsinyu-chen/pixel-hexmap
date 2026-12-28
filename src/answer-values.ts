import { isRecord } from './tile-values.js';

export const textOf = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
/** The words of a setting for a direction. Some models write a word of the question there instead, where the setting has none. */
export const headingOf = (value: unknown) => (/^(here|none|unsaid)$/i.test(textOf(value)) ? '' : textOf(value));
export const isOneOf = <T extends string>(words: readonly T[]) => (value: unknown): value is T => (words as readonly unknown[]).includes(value);
export const isKeyOf = <K extends string>(words: Readonly<Record<K, unknown>>, value: unknown): value is K => typeof value === 'string' && Object.hasOwn(words, value);
/** The first `most` names of a list, each once. */
export const namesOf = (value: unknown, most: number): string[] => [...new Set((Array.isArray(value) ? value : []).slice(0, most).map(textOf).filter(Boolean))];
/** The first `most` of a list of things with a name, one for each name. */
export const eachOnce = (value: unknown, most: number) => listOf(value, most).filter(({ name }, i, all) => all.findIndex(other => textOf(other['name']) === textOf(name)) === i);
/** The first `most` of a list, each as a record. */
export const listOf = (value: unknown, most: number): Record<string, unknown>[] => (Array.isArray(value) ? value : []).slice(0, most).filter(isRecord);
