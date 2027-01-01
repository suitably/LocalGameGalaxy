// @vitest-environment happy-dom
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import { libraryShareApi } from '../../../../../lib/companion/libraryShareApi';
import { mountForTests } from '../../../../../lib/testing/mountForTests';
import { AnnounceSwitch } from '../AnnounceSwitch';
import { FoundHosts } from '../FoundHosts';

vi.mock('react-i18next', () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t }) };
});
vi.mock('../../../../../lib/companion/libraryShareApi', () => ({
  libraryShareApi: { discovery: vi.fn(), announce: vi.fn() },
}));

const mount = mountForTests();
const network = {
  available: true,
  canAnnounce: true,
  announce: true,
  hosts: [{ name: '<b>PC</b>', address: '192.168.1.20:3000', paired: true }],
};

it('lists the hosts as text and fills in the chosen address', async () => {
  vi.mocked(libraryShareApi.discovery).mockResolvedValue(network);
  const picked = vi.fn();
  await mount(<FoundHosts onPick={picked} />);
  expect(document.body.textContent).toContain('<b>PC</b>');
  expect(document.body.querySelector('b')).toBeNull();
  expect(document.body.textContent).toContain('server.library_share.found_paired');
  await act(async () => document.body.querySelector<HTMLElement>('[role="button"]')?.click());
  expect(picked).toHaveBeenCalledWith('192.168.1.20:3000');
});

it('turns the announcement off', async () => {
  vi.mocked(libraryShareApi.discovery).mockResolvedValue(network);
  vi.mocked(libraryShareApi.announce).mockResolvedValue({ ...network, announce: false });
  await mount(<AnnounceSwitch />);
  const box = () => document.body.querySelector<HTMLInputElement>('input[type="checkbox"]');
  expect(box()?.checked).toBe(true);
  await act(async () => box()?.click());
  expect(libraryShareApi.announce).toHaveBeenCalledWith(false);
  expect(box()?.checked).toBe(false);
});

it('shows nothing on a server without the route', async () => {
  vi.mocked(libraryShareApi.discovery).mockRejectedValue(new Error('404'));
  await mount(<FoundHosts onPick={vi.fn()} />);
  expect(document.body.textContent).toBe('');
});
