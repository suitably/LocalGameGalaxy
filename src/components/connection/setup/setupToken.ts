/**
 * The setup wizard's token. It is a draft: only the generated files carry it until a server that
 * knows it is connected, so opening or trying the wizard changes no connection.
 */
import { randomHex } from '../../../lib/secureRandom';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { getHelperToken } from '../../../lib/companion/companionSettings';

interface Draft {
  token: string;
  /** The token stored at that time; once another one is stored, the draft is stale. */
  replaces: string;
  /** Set once the token was saved or copied in a setup for a server on another computer. */
  inConfig?: boolean;
}

function keepDraft(token: string, inConfig?: boolean): string {
  const draft: Draft = { token, replaces: getHelperToken(), ...(inConfig && { inConfig }) };
  storage.setJson(STORAGE_KEYS.SETUP_TOKEN_DRAFT, draft);
  return token;
}

/** The draft unless another token was stored since. */
function currentDraft(): Partial<Draft> | null {
  const draft = storage.getJson<Partial<Draft> | null>(STORAGE_KEYS.SETUP_TOKEN_DRAFT, null);
  return draft?.token && draft.replaces === getHelperToken() ? draft : null;
}

/** A fresh token, kept so that reopening the wizard shows the one in the downloaded files. */
export const newSetupToken = (): string => keepDraft(randomHex(16));

/** The draft, else the stored token (whatever its length), else a fresh draft. */
export function readSetupToken(): string {
  return currentDraft()?.token || getHelperToken() || newSetupToken();
}

/** Remembers that the server on another computer will know this token (#2577). */
export const keepConfigToken = (token: string): string => keepDraft(token, true);

/** The token of the setup saved or copied for another computer, '' when there is none. */
export function savedConfigToken(): string {
  const draft = currentDraft();
  return (draft?.inConfig && draft.token) || '';
}
