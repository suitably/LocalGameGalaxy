/**
 * Library sharing between two companion servers (ADR-0015 decision 4): calls to this device's
 * own server. `/api/share/*` opens a share for one other device; `/api/share/pull/*` copies
 * chosen items from another server's share. Routes: docs/tech/server-security.md §3b.
 */
import { companionRequest, jsonBody } from './companionHttp';
import { RELAYED_LIMIT_MS } from './companionRequest';

type ShareItemKind = 'song' | 'tabletop';

export interface ShareStatus {
  active: boolean;
  expiresAt: number | null;
  /** A code is waiting; no device joined yet. */
  codePending: boolean;
  peer: { name: string; address: string; since: number } | null;
  /** The device that joins will be remembered; missing on an older server. */
  remember?: boolean;
  /** What the other device enters to reach this server (`<LAN address>:<port>`). */
  address: string;
}

export interface ShareOpened {
  code: string;
  codeExpiresAt: number;
  expiresAt: number;
  address: string;
}

export interface PullManifestItem {
  kind: ShareItemKind;
  id: string;
  title: string;
  creator: string | null;
  folder: string;
  files: number;
  bytes: number;
  /** A folder with the copy's name already exists on this server. */
  folderExists: boolean;
}

export type PullItemStatus =
  'pending' | 'running' | 'done' | 'present' | 'differs' | 'error' | 'cancelled';

export interface PullItemState {
  kind: ShareItemKind;
  id: string;
  title: string;
  status: PullItemStatus;
  bytesDone: number;
  bytesTotal: number;
  error: string | null;
  /** Files left out because they are here with other content; an older server sends none. */
  differs?: string[];
  /** This item takes only the song's lyrics. */
  lyrics?: boolean;
}

export interface PullStatus {
  connected: boolean;
  source: { url: string; expiresAt: number } | null;
  running: boolean;
  items: PullItemState[];
  /** The answer to a connect: the remembered device did not answer at any address. */
  away?: boolean;
  /** The answer to a connect: not remembered, another key is already pinned for that device. */
  clash?: boolean;
}

/**
 * The key fingerprint of a paired device: `pending` waits until the user has compared `check` on
 * both devices, `none` needs pairing again for the encrypted connection.
 */
export type HostLinkStatus = { state: 'confirmed' | 'none' } | { state: 'pending'; check: string };

/** A song here without separated tracks that the other server has with them. */
export interface StemOffer {
  id: string;
  title: string;
  artist: string;
  /** `same`: the tracks can be added. `different`: only their whole version can be taken. */
  recording: 'same' | 'different';
  bytes: number;
}

export interface StemOffers {
  /** The server still compares; `checked` of `total` songs are done. */
  checking: boolean;
  total: number;
  checked: number;
  failed: number;
  offers: StemOffer[];
}

/** A song's `.txt` on one side: when it was changed, and which host AI-synced it, if known. */
interface LyricsSide {
  changedAt: number;
  aiSync: string | null;
}

/** A song both have with the same recording, whose lyrics are other ones on the other server. */
export interface LyricsOffer {
  id: string;
  title: string;
  artist: string;
  theirs: LyricsSide;
  ours: LyricsSide;
}

export interface LyricsOffers {
  checking: boolean;
  total: number;
  checked: number;
  failed: number;
  offers: LyricsOffer[];
}

/**
 * One item to copy; `stems` fetches only a song's tracks, `replace` also their recording,
 * `lyrics` only their lyrics in place of ours.
 */
export type PullRequest = Pick<PullManifestItem, 'kind' | 'id'> & {
  stems?: 'add' | 'replace';
  lyrics?: true;
};

/** A device this server remembers: it may connect without a code until it is revoked. */
export interface ShareGrant {
  id: string;
  name: string;
  createdAt: number;
  lastUsedAt: number | null;
  /** `process`: it may ask this server to separate vocals; an older server sends no list. */
  scopes?: string[];
  /** Missing on an older server, or one without the port for paired devices. */
  link?: HostLinkStatus;
}

/** A server that remembers this one. */
export interface RememberedHost {
  id: string;
  name: string;
  /** The address tried first. */
  url: string;
  /** No address answered the last time. */
  away?: boolean;
  createdAt: number;
  lastUsedAt: number;
  link?: HostLinkStatus;
  /** Its songs appear in this device's library; an older server knows no such switch. */
  showSongs?: boolean;
}

/** A host heard of on the server's local network. Its name and address are claims. */
interface FoundHost {
  /** For a paired one the name stored at its pairing, else what it announces. */
  name: string;
  /** What is typed to connect with a code. */
  address: string;
  paired: boolean;
}

export interface HostsOnNetwork {
  /** False when the server does not listen (switched off, or the port is taken). */
  available: boolean;
  canAnnounce: boolean;
  announce: boolean;
  hosts: FoundHost[];
}

const post = (value: unknown = {}) => jsonBody('POST', value);

export const libraryShareApi = {
  shareStatus: () => companionRequest<ShareStatus>('/api/share/status'),
  openShare: (remember = false) =>
    companionRequest<ShareOpened>('/api/share/open', post({ remember })),
  closeShare: () => companionRequest<ShareStatus>('/api/share/close', post()),

  grants: () =>
    companionRequest<{ grants: ShareGrant[] }>('/api/share/grants').then((body) => body.grants),
  allowProcessing: (id: string, process: boolean) =>
    companionRequest<{ grants: ShareGrant[] }>(
      `/api/share/grants/${encodeURIComponent(id)}`,
      jsonBody('PUT', { process }),
    ).then((body) => body.grants),
  /** The same check code showed on both devices. */
  confirmGrant: (id: string, check: string) =>
    companionRequest<{ grants: ShareGrant[] }>(
      `/api/share/grants/${encodeURIComponent(id)}/confirm`,
      post({ check }),
    ).then((body) => body.grants),
  revokeGrant: (id: string) =>
    companionRequest<{ grants: ShareGrant[] }>(`/api/share/grants/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }).then((body) => body.grants),

  hosts: () =>
    companionRequest<{ hosts: RememberedHost[] }>('/api/share/pull/hosts').then(
      (body) => body.hosts,
    ),
  forgetHost: (id: string) =>
    companionRequest<{ hosts: RememberedHost[] }>(
      `/api/share/pull/hosts/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
    ).then((body) => body.hosts),
  /** The user saw the same check code on both devices: only now is the host used. */
  confirmHost: (id: string, check: string) =>
    companionRequest<{ hosts: RememberedHost[] }>(
      `/api/share/pull/hosts/${encodeURIComponent(id)}/confirm`,
      post({ check }),
    ).then((body) => body.hosts),
  showSongs: (id: string, showSongs: boolean) =>
    companionRequest<{ hosts: RememberedHost[] }>(
      `/api/share/pull/hosts/${encodeURIComponent(id)}`,
      jsonBody('PUT', { showSongs }),
    ).then((body) => body.hosts),
  /** `address` only when the other server has a new one. */
  connectRemembered: (hostId: string, address?: string) =>
    companionRequest<PullStatus>('/api/share/pull/connect', {
      ...post({ hostId, address }),
      timeoutMs: RELAYED_LIMIT_MS,
    }),

  discovery: () => companionRequest<HostsOnNetwork>('/api/share/discovery'),
  announce: (announce: boolean) =>
    companionRequest<HostsOnNetwork>('/api/share/discovery', jsonBody('PUT', { announce })),

  pullStatus: () => companionRequest<PullStatus>('/api/share/pull/status'),
  /** `remember`: this user wants the other device as a paired host. */
  connect: (address: string, code: string, remember = false) =>
    companionRequest<PullStatus>('/api/share/pull/connect', {
      ...post({ address, code, remember }),
      timeoutMs: RELAYED_LIMIT_MS,
    }),
  manifest: () =>
    companionRequest<{ items: PullManifestItem[] }>('/api/share/pull/manifest', {
      timeoutMs: RELAYED_LIMIT_MS,
    }).then((body) => body.items),
  stemOffers: () => companionRequest<StemOffers>('/api/share/pull/stems'),
  lyricsOffers: () => companionRequest<LyricsOffers>('/api/share/pull/lyrics'),
  start: (items: PullRequest[]) =>
    companionRequest<PullStatus>('/api/share/pull/start', {
      ...post({ items }),
      timeoutMs: RELAYED_LIMIT_MS,
    }),
  cancel: () => companionRequest<PullStatus>('/api/share/pull/cancel', post()),
  disconnect: () => companionRequest<PullStatus>('/api/share/pull/disconnect', post()),
};
