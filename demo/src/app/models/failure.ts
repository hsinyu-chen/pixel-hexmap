import type { Connection } from './asking';

/**
 * Why there is no answer to use: `noService`, `noServer` and `noServerFromWeb` could not be reached, the last two being near and the last one asked
 * by a page of the web; `incomplete` are settings without an address or a key; `refused` and `locked` want another key, the latter where the settings
 * have no place for one; `cut` ran into the longest answer allowed, `broken` lost the connection, `endless` went on and on; `gone` are settings that
 * are there no more, `notLoaded` is the part of the page that asks. Of the model
 * in the browser: `notDone` is all that went wrong in it, `withheld` an answer that the browser does not give out, `removed` a model that can be downloaded
 * again, and `absent` one that cannot.
 */
export type FailureKind =
  | 'noService' | 'noServer' | 'noServerFromWeb' | 'incomplete' | 'refused' | 'locked' | 'service'
  | 'empty' | 'cut' | 'broken' | 'endless' | 'unreadable' | 'gone' | 'notLoaded'
  | 'notDone' | 'withheld' | 'removed' | 'absent';

export interface Failure {
  readonly kind: FailureKind;
  /** What the service said to it, short and without the key. */
  readonly says?: string;
}

/** A failure that is already known for what it is. */
export class Unanswered extends Error {
  constructor(readonly kind: FailureKind) {
    super(kind);
  }
}

/** The one provider that asks at one address only, whatever the settings still hold from before. */
const HAS_NO_ADDRESS = 'gemini';
/** The one provider that sends no key. */
const HAS_NO_KEY = 'llama.cpp';

const LONGEST_SAID = 200;
/** This many characters of a key on end are not shown. */
const KEY_PIECE = 8;
/** What is shorter is no secret, such as the `none` that some give a server of their own. */
const SHORTEST_KEY = 5;

/** What `error`, thrown on the way to `connection` or by it, comes down to for the visitor of a page that came by https, if it `isSecure`. */
export function failureOf(error: unknown, { provider, settings }: Connection, isSecure: boolean): Failure {
  if (error instanceof Unanswered) return { kind: error.kind };
  const message = error instanceof Error ? error.message : String(error);
  const key = settings.apiKey?.trim() ?? '';
  // A request that got no answer; browsers do not tell a page why.
  if (error instanceof TypeError) {
    if (/\bmodule\b/i.test(message)) return { kind: 'notLoaded' };
    // No request can carry such a key.
    if (/[^\x20-\x7e]/.test(key)) return { kind: 'refused' };
    const address = provider.providerName === HAS_NO_ADDRESS ? '' : settings.baseUrl;
    if (!isNear(address, provider.getCapabilities(settings).isLocalProvider)) return { kind: 'noService' };
    return { kind: isSecure ? 'noServerFromWeb' : 'noServer' };
  }
  const status = statusOf(error, message);
  if (status === undefined && !provider.isConfigured(settings)) return { kind: 'incomplete' };
  // Gemini answers 400 to a wrong key.
  const isRefused = status === 401 || status === 403 || (status === 400 && /api.?key/i.test(message));
  const refused = provider.providerName === HAS_NO_KEY ? 'locked' : 'refused';
  return { kind: isRefused ? refused : 'service', says: cut(withoutKey(saidIn(message), key)) };
}

function statusOf(error: unknown, message: string): number | undefined {
  const { status } = Object(error) as { readonly status?: unknown };
  if (typeof status === 'number') return status;
  const [, inMessage] = /\((\d{3})\)/.exec(message) ?? [];
  return inMessage === undefined ? undefined : Number(inMessage);
}

/** Whether `address` is on the computer of the visitor or in the network around it. */
function isNear(address = '', byDefault: boolean): boolean {
  if (address.trim() === '') return byDefault;
  const host = URL.canParse(address.trim()) ? new URL(address.trim()).hostname : '';
  return !/[.:]/.test(host) || /^\[(::1|f[cde])|^(127|10|192\.168|172\.(1[6-9]|2\d|3[01])|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\.[\d.]+$|\.(local|localhost|lan|internal)$/.test(host);
}

/** The words for a person in `message`, which may hold the JSON a service answered with. */
function saidIn(message: string): string {
  try {
    const { error, message: outer } = JSON.parse(message.slice(message.indexOf('{'), message.lastIndexOf('}') + 1));
    const said: unknown = typeof error === 'string' ? error : error?.message ?? outer;
    // Google's holds another such JSON.
    if (typeof said === 'string' && said !== '') return saidIn(said);
  } catch {
    // It holds none.
  }
  return message;
}

/** `text` with dots for every piece of `key` in it: some services cut or change the key they repeat. */
export function withoutKey(text: string, key: string): string {
  if (key.length < SHORTEST_KEY) return text;
  const least = Math.min(KEY_PIECE, key.length);
  let shown = '';
  for (let at = 0; at < text.length;) {
    let length = 0;
    if (key.includes(text.slice(at, at + least)) && at + least <= text.length) {
      length = least;
      while (at + length < text.length && key.includes(text.slice(at, at + length + 1))) length++;
    }
    shown += length > 0 ? '•••' : text[at];
    at += length || 1;
  }
  return shown;
}

function cut(text: string): string {
  const line = text.replace(/\s+/gu, ' ').trim();
  return line.length > LONGEST_SAID ? `${line.slice(0, LONGEST_SAID)}…` : line;
}
