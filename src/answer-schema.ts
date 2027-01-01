/** What the JSON Schemas of the answers of a model are put together from, and the sentence that goes with them. */
export const JSON_ONLY = 'Answer with the JSON object only. The first character of your answer is {.';

export const text = (maxLength: number) => ({ type: 'string', maxLength });
export const oneOf = (values: readonly string[]) => ({ type: 'string', enum: values });
export const whole = (minimum: number, maximum: number) => ({ type: 'integer', minimum, maximum });
/**
 * A whole number that what reads the answer brings down to the most there is. An answer that its schema's grammar writes
 * cannot go past `maximum`: 120000 under 16000 comes out as 12000. There is still one, or some models write digits without an end.
 */
export const wholeFrom = (minimum: number) => whole(minimum, 999_999_999);
export const amount = (maximum: number) => ({ type: 'number', minimum: 0, maximum });
export const yesOrNo = { type: 'boolean' };
export const allOf = (properties: Readonly<Record<string, object>>) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
