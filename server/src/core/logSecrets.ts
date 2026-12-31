const HIDDEN = '[hidden]';

/** Lower case. `participant` opens a person's draws in the draw pot, like a key. */
const SECRET_PARAMS = new Set(['token', 'code', 'apikey', 'participant']);

const PARAM = /([?&])([^=&?\s]*)=([^&\s]*)/g;

const decode = (text: string): string => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text; // broken escapes
  }
};

const redact = (text: string, hideValue: (value: string) => string): string =>
  text.replace(PARAM, (_match, separator: string, name: string, value: string) => {
    const secret = SECRET_PARAMS.has(decode(name).toLowerCase());
    return `${separator}${name}=${secret ? HIDDEN : hideValue(value)}`;
  });

/** A value may be an address with a key of its own (`/tabletop/proxy-image?url=…`). */
const redactNested = (value: string): string => {
  const address = decode(value);
  const redacted = redact(address, (inner) => inner);
  return redacted === address ? value : encodeURIComponent(redacted);
};

/** A log line without the values of `token`, `code`, `apiKey` and `participant` in addresses (#2195). */
export const redactQuery = (line: string): string => redact(line, redactNested);
