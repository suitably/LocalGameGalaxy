import type Client from 'bittorrent-tracker';

export interface TrackerItem {
  url: string;
  type: 'backend' | 'public' | 'custom';
  enabled: boolean;
}

export const DEFAULT_PUBLIC_TRACKERS: readonly string[] = [
  'wss://tracker.openwebtorrent.com',
  'wss://tracker.webtorrent.dev',
];

/** A swarm member as the tracker client reports it (a `@thaunknown/simple-peer` with a few id slots). */
export type TrackerPeer = Client.TrackerPeer;
