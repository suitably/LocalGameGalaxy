// @vitest-environment happy-dom
import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { libraryShareApi } from '../../../../../lib/companion/libraryShareApi';
import { MyDevices } from '../MyDevices';
import { PairingNotice } from '../PairingNotice';
import { RememberedHosts } from '../RememberedHosts';

vi.mock('react-i18next', () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t, i18n: { language: 'en' } }) };
});
vi.mock('../../../../../lib/companion/libraryShareApi', () => ({
  libraryShareApi: {
    grants: vi.fn(),
    revokeGrant: vi.fn(),
    confirmGrant: vi.fn(),
    allowProcessing: vi.fn(),
    hosts: vi.fn(),
    forgetHost: vi.fn(),
    confirmHost: vi.fn(),
  },
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLElement;
let root: Root;

beforeEach(() => {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

const hosts = (props: Partial<ComponentProps<typeof RememberedHosts>>) => (
  <RememberedHosts
    busy={false}
    address=""
    reloadKey={0}
    onConnect={vi.fn()}
    onPairAgain={vi.fn()}
    {...props}
  />
);

const click = async (label: string) => {
  const button = [...document.querySelectorAll('button')]
    .reverse()
    .find((b) => b.textContent === label);
  expect(button, label).toBeDefined();
  await act(async () => button?.click());
};

it('revokes a device only after asking', async () => {
  vi.mocked(libraryShareApi.grants).mockResolvedValue([
    { id: 'g1', name: 'Phone', createdAt: 1, lastUsedAt: null },
  ]);
  vi.mocked(libraryShareApi.revokeGrant).mockResolvedValue([]);
  await act(async () => root.render(<MyDevices />));
  expect(container.textContent).toContain('Phone');
  expect(container.textContent).toContain('server.library_share.never_used');

  await click('server.library_share.revoke');
  expect(libraryShareApi.revokeGrant).not.toHaveBeenCalled();
  await click('server.library_share.revoke');
  expect(libraryShareApi.revokeGrant).toHaveBeenCalledWith('g1');
  expect(container.textContent).not.toContain('Phone');
});

it('lets a device ask for vocal separation only when switched on', async () => {
  const device = { id: 'g1', name: 'Phone', createdAt: 1, lastUsedAt: null };
  vi.mocked(libraryShareApi.grants).mockResolvedValue([{ ...device, scopes: ['pull'] }]);
  vi.mocked(libraryShareApi.allowProcessing).mockResolvedValue([
    { ...device, scopes: ['pull', 'process'] },
  ]);
  await act(async () => root.render(<MyDevices />));
  const box = () => container.querySelector<HTMLInputElement>('input[type="checkbox"]');
  expect(box()?.checked).toBe(false);
  await act(async () => box()?.click());
  expect(libraryShareApi.allowProcessing).toHaveBeenCalledWith('g1', true);
  expect(box()?.checked).toBe(true);
});

it('connects to a remembered device with the typed address', async () => {
  vi.mocked(libraryShareApi.hosts).mockResolvedValue([
    { id: 'h1', name: 'Laptop', url: 'http://192.168.1.20:3000', createdAt: 1, lastUsedAt: 2 },
  ]);
  const onConnect = vi.fn().mockResolvedValue(undefined);
  await act(async () => root.render(hosts({ address: '192.168.1.30', onConnect })));
  await click('server.library_share.connect');
  expect(onConnect).toHaveBeenCalledWith('h1', '192.168.1.30');
});

it('shows a device as away, and offers to pair one without a fingerprint again', async () => {
  vi.mocked(libraryShareApi.hosts).mockResolvedValue([
    {
      id: 'h1',
      name: 'Laptop',
      url: '192.168.1.20:47801',
      away: true,
      createdAt: 1,
      lastUsedAt: 2,
      link: { state: 'none' },
    },
  ]);
  const onPairAgain = vi.fn();
  await act(async () => root.render(hosts({ onPairAgain })));
  expect(container.textContent).toContain('server.library_share.away');
  expect(container.textContent).not.toContain('server.library_share.connect');
  await click('server.library_share.pair_again');
  expect(onPairAgain).toHaveBeenCalled();
});

const waiting = {
  id: 'g1',
  name: 'Phone',
  createdAt: 1,
  lastUsedAt: null,
  link: { state: 'pending' as const, check: 'AAAA-BBBB-CCCC' },
};

it('asks to compare the check code, with "does not match" as the default', async () => {
  vi.mocked(libraryShareApi.grants).mockResolvedValue([waiting]);
  vi.mocked(libraryShareApi.confirmGrant).mockResolvedValue([
    { ...waiting, link: { state: 'confirmed' } },
  ]);
  await act(async () => root.render(<MyDevices />));
  expect(document.body.textContent).toContain('AAAA-BBBB-CCCC');
  expect(document.activeElement?.textContent).toBe('server.library_share.check_mismatch');

  await click('server.library_share.check_match');
  expect(libraryShareApi.confirmGrant).toHaveBeenCalledWith('g1', 'AAAA-BBBB-CCCC');
  expect(container.textContent).toContain('server.library_share.link_confirmed');
});

it('removes the device when the codes differ', async () => {
  vi.mocked(libraryShareApi.grants).mockResolvedValue([waiting]);
  vi.mocked(libraryShareApi.revokeGrant).mockResolvedValue([]);
  await act(async () => root.render(<MyDevices />));
  await click('server.library_share.check_mismatch');
  expect(libraryShareApi.revokeGrant).toHaveBeenCalledWith('g1');
  expect(container.textContent).not.toContain('Phone');
});

it('shows the check code on the device that entered the one-time code', async () => {
  vi.mocked(libraryShareApi.hosts).mockResolvedValue([{ ...waiting, url: 'x', lastUsedAt: 2 }]);
  await act(async () => root.render(<PairingNotice connected />));
  expect(container.textContent).toContain('AAAA-BBBB-CCCC');
});

it('uses a host only after its check code is confirmed here too', async () => {
  vi.mocked(libraryShareApi.hosts).mockResolvedValue([{ ...waiting, url: 'x', lastUsedAt: 2 }]);
  vi.mocked(libraryShareApi.confirmHost).mockResolvedValue([]);
  await act(async () => root.render(hosts({})));
  expect(container.textContent).not.toContain('server.library_share.connect');
  await act(async () => root.render(<PairingNotice connected />));
  await click('server.library_share.check_match');
  expect(libraryShareApi.confirmHost).toHaveBeenCalledWith('g1', 'AAAA-BBBB-CCCC');
});
