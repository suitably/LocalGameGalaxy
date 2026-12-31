import type { ScreenPlatform } from '../../../lib/secondScreen';

/** The three answers to "Where should your games run?", apps first, a permanent server last. */
export const HOST_OPTIONS = ['device', 'computer', 'always_on'] as const;
export type HostOptionId = (typeof HOST_OPTIONS)[number];

export type HostVariantId =
  'linux_phone' | 'android' | 'ios' | 'win' | 'mac' | 'linux' | 'docker' | 'terminal';

interface HostDownload {
  href: string;
  /** Translation key below `server.setup.downloads`. */
  label: 'app_source' | 'package' | 'package_intel' | 'package_apple_silicon' | 'package_arm64';
}

interface HostVariantBase {
  id: HostVariantId;
  option: HostOptionId;
  /** Shown in the picker; a product name or a translation key below `server.setup.names`. */
  name: { text: string } | { key: string };
}

/** One way to run a host. A new app or platform is one entry in `HOST_VARIANTS`. */
export type HostVariant = HostVariantBase &
  (
    | {
        kind: 'guide';
        /** Texts of the three steps: `server.setup.guides.<guide>.{get,start,pair}`. */
        guide: 'party_games' | 'rooms_only' | 'package';
        downloads: HostDownload[];
        /** Files in the downloaded folder that start it, any of them. */
        startFiles?: string[];
        /** Hosts party rooms only: no Nexumia server, so there is nothing to search or pair. */
        roomsOnly?: boolean;
      }
    /** Docker and terminal build their steps from the choices and the token. */
    | { kind: 'docker' }
    | { kind: 'terminal' }
  );

const RELEASE = 'https://github.com/suitably/LocalGameGalaxy/releases/latest/download';

export const HOST_VARIANTS: readonly HostVariant[] = [
  {
    id: 'linux_phone',
    option: 'device',
    name: { key: 'linux_phone' },
    kind: 'guide',
    guide: 'party_games',
    downloads: [{ href: 'https://flatpak.nexumia.de', label: 'app_source' }],
  },
  {
    id: 'android',
    option: 'device',
    name: { text: 'Android' },
    kind: 'guide',
    guide: 'rooms_only',
    downloads: [],
    roomsOnly: true,
  },
  {
    id: 'ios',
    option: 'device',
    name: { text: 'iPhone / iPad' },
    kind: 'guide',
    guide: 'rooms_only',
    downloads: [],
    roomsOnly: true,
  },
  {
    id: 'win',
    option: 'computer',
    name: { text: 'Windows' },
    kind: 'guide',
    guide: 'package',
    downloads: [{ href: `${RELEASE}/nexumia-server-win.zip`, label: 'package' }],
    startFiles: ['start-server.bat'],
  },
  {
    id: 'mac',
    option: 'computer',
    name: { text: 'macOS' },
    kind: 'guide',
    guide: 'package',
    downloads: [
      { href: `${RELEASE}/nexumia-server-macos-arm64.tar.gz`, label: 'package_apple_silicon' },
      { href: `${RELEASE}/nexumia-server-macos.tar.gz`, label: 'package_intel' },
    ],
    startFiles: ['start-server.command'],
  },
  {
    id: 'linux',
    option: 'computer',
    name: { text: 'Linux' },
    kind: 'guide',
    guide: 'package',
    downloads: [
      { href: `${RELEASE}/nexumia-server-linux.tar.gz`, label: 'package' },
      { href: `${RELEASE}/nexumia-server-linux-arm64.tar.gz`, label: 'package_arm64' },
    ],
    startFiles: ['start-server.sh', 'NexumiaServer.desktop'],
  },
  { id: 'docker', option: 'always_on', name: { text: 'Docker Compose' }, kind: 'docker' },
  { id: 'terminal', option: 'always_on', name: { key: 'terminal' }, kind: 'terminal' },
];

export const variantsOf = (option: HostOptionId): HostVariant[] =>
  HOST_VARIANTS.filter((variant) => variant.option === option);

export const findVariant = (id: HostVariantId): HostVariant =>
  HOST_VARIANTS.find((variant) => variant.id === id)!;

type DetectedPlatform = Pick<ScreenPlatform, 'native' | 'android'> & {
  userAgent: string;
  touchPoints: number;
};

/**
 * The way to host that fits the device in hand. A Linux phone names itself only through "Mobile"
 * in the user agent; a browser that leaves it out gets the Linux computer entry.
 */
export function detectHostVariant(platform: DetectedPlatform): HostVariantId {
  const { native, android, userAgent, touchPoints } = platform;
  if (native || android) return 'android';
  if (/iPhone|iPad|iPod/.test(userAgent)) return 'ios';
  // iPadOS introduces itself as a Mac, but no Mac has a touch screen.
  if (userAgent.includes('Mac')) return touchPoints > 1 ? 'ios' : 'mac';
  if (userAgent.includes('Win')) return 'win';
  return userAgent.includes('Mobi') ? 'linux_phone' : 'linux';
}
