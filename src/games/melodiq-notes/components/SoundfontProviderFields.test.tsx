/** A screen reader says what the soundfont dropdown is for (#2432). */
// @vitest-environment happy-dom
import { expect, it } from 'vitest';
import { realTexts } from '../../../lib/testing/deleteQuestion';
import { dropdownNames } from '../../../lib/testing/dropdownNames';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { SoundfontProviderFields } from './SoundfontProviderFields';

const show = mountForTests();

it('names the soundfont dropdown', async () => {
  await realTexts('en');
  await show(
    <SoundfontProviderFields config={{ provider: 'fluid' } as never} onChange={() => {}} />,
  );
  expect(dropdownNames()).toEqual(['Soundfont library']);
});
