/** What the JSON Schemas of the answers of a model are put together from, and the sentence that goes with them. */
export const JSON_ONLY = 'Answer with the JSON object only. The first character of your answer is {.';

export const text = (maxLength: number) => ({ type: 'string', maxLength });
export const oneOf = (values: readonly string[]) => ({ type: 'string', enum: values });
export const whole = (minimum: number, maximum: number) => ({ type: 'integer', minimum, maximum });
export const amount = (maximum: number) => ({ type: 'number', minimum: 0, maximum });
export const yesOrNo = { type: 'boolean' };
export const allOf = (properties: Readonly<Record<string, object>>) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
