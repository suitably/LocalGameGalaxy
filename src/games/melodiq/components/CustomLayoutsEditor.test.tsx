/** The singer lanes setting: closed at the end of the page, errors at the field (#2204). */
// @vitest-environment happy-dom
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { SettingsProvider } from '../hooks/SettingsContext';
import { DEFAULT_SETTINGS } from '../hooks/settingsStorage';
import { CustomLayoutsEditor } from './CustomLayoutsEditor';
import { GameSettingsPanel } from './GameSettingsPanel';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({
    t: (key: string, values?: object) => (values ? `${key} ${JSON.stringify(values)}` : key),
    i18n: { language: 'en' },
  }),
}));

const show = mountForTests();
const INVALID = 'melodiq.settings_panel.layout_invalid';
const TOO_FEW = 'melodiq.settings_panel.layout_too_few';
const inputs = () => [...document.querySelectorAll<HTMLInputElement>('input')];

const type = (input: HTMLInputElement, value: string) =>
  act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });

it.each(['1.2', '2-2', 'auto', '0', ''])('shows no error for %j', async (rule) => {
  await show(<CustomLayoutsEditor layouts={{ 3: rule }} onChange={() => {}} />);
  expect(document.body.textContent).not.toContain(INVALID);
  expect(document.body.textContent).not.toContain(TOO_FEW);
});

it('shows an error at a stored rule the stage does not understand', async () => {
  await show(<CustomLayoutsEditor layouts={{ 2: '1fr 1fr' }} onChange={() => {}} />);
  expect(inputs()[0].getAttribute('aria-invalid')).toBe('true');
  const errorId = inputs()[0].getAttribute('aria-describedby') ?? '';
  expect(document.getElementById(errorId)?.textContent).toBe(INVALID);
});

it('shows how many singers a stored rule has room for (#2250)', async () => {
  await show(<CustomLayoutsEditor layouts={{ 3: '1.1' }} onChange={() => {}} />);
  expect(inputs()[0].getAttribute('aria-invalid')).toBe('true');
  const errorId = inputs()[0].getAttribute('aria-describedby') ?? '';
  expect(document.getElementById(errorId)?.textContent).toBe(
    `${TOO_FEW} ${JSON.stringify({ places: 2, singers: 3 })}`,
  );
});

it('does not add a rule with too few places (#2250)', async () => {
  const onChange = vi.fn();
  await show(<CustomLayoutsEditor layouts={{}} onChange={onChange} />);
  const [count, rule] = inputs();
  const add = () => act(async () => document.querySelector<HTMLElement>('button')?.click());

  await type(rule, '1.1');
  expect(document.body.textContent).not.toContain(TOO_FEW);
  await type(count, '3');
  expect(document.body.textContent).toContain(TOO_FEW);
  await add();
  expect(onChange).not.toHaveBeenCalled();

  await type(rule, '2.2');
  expect(document.body.textContent).not.toContain(TOO_FEW);
  await add();
  expect(onChange).toHaveBeenCalledWith({ 3: '2.2' });
});

it('adds a valid rule only', async () => {
  const onChange = vi.fn();
  await show(<CustomLayoutsEditor layouts={{}} onChange={onChange} />);
  const [count, rule] = inputs();
  const add = () => act(async () => document.querySelector<HTMLElement>('button')?.click());

  await type(count, '3');
  await type(rule, '1fr 1fr');
  expect(document.body.textContent).toContain(INVALID);
  await add();
  expect(onChange).not.toHaveBeenCalled();

  await type(rule, '1.2 ');
  expect(document.body.textContent).not.toContain(INVALID);
  await add();
  expect(onChange).toHaveBeenCalledWith({ 3: '1.2' });
});

it('is closed in "Advanced", after the everyday settings', async () => {
  await show(
    <SettingsProvider>
      <GameSettingsPanel settings={DEFAULT_SETTINGS} onUpdateSetting={() => {}} />
    </SettingsProvider>,
  );
  const summaries = [...document.querySelectorAll<HTMLElement>('button[aria-expanded]')];
  expect(summaries.map((s) => [s.textContent, s.getAttribute('aria-expanded')])).toEqual([
    ['melodiq.settings_panel.advanced', 'false'],
    ['melodiq.settings_panel.dev_options', 'false'],
  ]);
  const text = document.body.textContent ?? '';
  expect(text.indexOf('settings_panel.custom_layouts')).toBeGreaterThan(
    text.indexOf('settings_panel.fallback_background'),
  );
});
