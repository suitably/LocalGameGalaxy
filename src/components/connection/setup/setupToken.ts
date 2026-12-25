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
}

function keepDraft(token: string): string {
  storage.setJson(STORAGE_KEYS.SETUP_TOKEN_DRAFT, { token, replaces: getHelperToken() });
  return token;
}

/** A fresh token, kept so that reopening the wizard shows the one in the downloaded files. */
export const newSetupToken = (): string => keepDraft(randomHex(16));

/** The draft, else the stored token (whatever its length), else a fresh draft. */
export function readSetupToken(): string {
  const draft = storage.getJson<Partial<Draft> | null>(STORAGE_KEYS.SETUP_TOKEN_DRAFT, null);
  const stored = getHelperToken();
  if (draft?.token && draft.replaces === stored) return draft.token;
  return stored || newSetupToken();
}
