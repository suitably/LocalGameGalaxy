/** The Connectivity page has one yellow button at a time: what to do first (#2380). */
// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { setHelperToken, setHelperUrl } from '../../../lib/companion/companionSettings';
import { primaryButtons } from '../../../lib/testing/primaryButtons';
import { typeInto } from '../../../lib/testing/typeInto';
import { en, NAS, stubServer, setupConnectivityPage } from './connectivityPageHarness';

vi.mock('react-i18next', async () => {
  const { localeT } = await import('../../../lib/testing/localeT');
  const value = { t: localeT('en'), i18n: { language: 'en' } };
  return { useTranslation: () => value };
});

const addressField = (placeholder: string) =>
  document.querySelector<HTMLInputElement>(`input[placeholder="${placeholder}"]`);

describe('main button of the Connectivity page', () => {
  const { render, text, type } = setupConnectivityPage();
  const addButtons = () =>
    [...document.querySelectorAll('button')].filter(
      (b) => b.textContent === en('signaling.add_button'),
    );

  it('is "Set up" without a server, also with the network settings open', async () => {
    stubServer(null);
    await render('signaling');
    expect(addButtons()).toHaveLength(2);
    type(en('turn.url'), 'turn:turn.example.com:3478');
    expect(primaryButtons()).toEqual([en('server.setup_new')]);
  });

  it('is none of the actions beside a list or a title once a server is connected', async () => {
    setHelperUrl(NAS);
    setHelperToken('key');
    stubServer(NAS);
    await render('signaling');
    expect(text()).toContain(en('server.directories.add_btn'));
    expect(primaryButtons()).toEqual([en('server.usdb.save_and_test')]);
  });

  it('offers "Add" for a server address only when one is typed', async () => {
    stubServer(null);
    await render('signaling');
    expect(addButtons().map((b) => b.disabled)).toEqual([true, true]);
    await typeInto(addressField(en('stun.placeholder')), '   ');
    expect(addButtons().map((b) => b.disabled)).toEqual([true, true]);
    await typeInto(addressField(en('stun.placeholder')), 'stun:stun.example.org:3478');
    expect(addButtons().map((b) => b.disabled)).toEqual([true, false]);
    act(() => addButtons()[1].click());
    expect(text()).toContain(en('stun.type_custom'));
    expect(addButtons().map((b) => b.disabled)).toEqual([true, true]);
  });
});
