// @vitest-environment happy-dom
import { act, type ReactNode } from 'react';
import { ThemeProvider } from '@mui/material/styles';
import { describe, expect, it, vi } from 'vitest';
import { appTheme } from '../../lib/theme';
import { mountForTests } from '../../lib/testing/mountForTests';
import { SettingRow } from './SettingRow';
import { SettingSlider, SettingSwitch, SettingToggleGroup } from './SettingControls';

const LABEL = 'Show ghost notes';
const TEXT = 'Grey notes show what the other singer does.';

const mount = mountForTests();
const render = (node: ReactNode) =>
  mount(
    <ThemeProvider theme={appTheme} storageManager={null}>
      {node}
    </ThemeProvider>,
  );

const elementWith = (text: string): HTMLElement => {
  const found = [...document.querySelectorAll<HTMLElement>('body *')].find(
    (el) => el.children.length === 0 && el.textContent === text,
  );
  if (!found) throw new Error(`no element with the text "${text}"`);
  return found;
};

const input = () => document.querySelector('input') as HTMLInputElement;
const byIds = (attribute: string) =>
  document.getElementById(input().getAttribute(attribute) ?? '')?.textContent;

describe('explanations below a setting (#2375)', () => {
  it.each([
    [
      'switch',
      <SettingSwitch checked={false} onChange={() => {}} label={LABEL} description={TEXT} />,
    ],
    [
      'toggle group',
      <SettingToggleGroup
        title={LABEL}
        value="a"
        options={[{ value: 'a', label: 'A' }]}
        onChange={() => {}}
        description={TEXT}
      />,
    ],
    ['slider', <SettingSlider label={LABEL} value={1} description={TEXT} />],
    [
      'row',
      <SettingRow label={LABEL} helper={TEXT}>
        <button />
      </SettingRow>,
    ],
  ])('are 14 px and not bold: %s', async (_name, node) => {
    await render(node);
    const style = getComputedStyle(elementWith(TEXT));
    expect(style.fontSize).toBe('14px');
    expect(style.fontWeight).toBe('400');
  });
});

describe('SettingSwitch', () => {
  it.each([false, true])(
    'keeps label and explanation in one block that switches (checkbox: %s)',
    async (checkbox) => {
      const onChange = vi.fn();
      await render(
        <SettingSwitch
          checkbox={checkbox}
          checked={false}
          onChange={onChange}
          label={LABEL}
          description={TEXT}
        />,
      );
      expect(elementWith(TEXT).parentElement).toBe(elementWith(LABEL).parentElement);
      await act(async () => elementWith(TEXT).click());
      expect(onChange).toHaveBeenCalledExactlyOnceWith(true);
    },
  );

  it('is named by the label alone and described by the explanation', async () => {
    await render(<SettingSwitch checked onChange={() => {}} label={LABEL} description={TEXT} />);
    expect(byIds('aria-labelledby')).toBe(LABEL);
    expect(byIds('aria-describedby')).toBe(TEXT);
  });

  it('has no description without an explanation', async () => {
    await render(<SettingSwitch checked onChange={() => {}} label={LABEL} />);
    expect(input().hasAttribute('aria-describedby')).toBe(false);
  });

  it('does not switch while disabled', async () => {
    const onChange = vi.fn();
    await render(<SettingSwitch disabled checked onChange={onChange} label={LABEL} />);
    await act(async () => elementWith(LABEL).click());
    expect(onChange).not.toHaveBeenCalled();
  });
});
