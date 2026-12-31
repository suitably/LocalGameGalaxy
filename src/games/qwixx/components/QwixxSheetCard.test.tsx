// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { contrastOf, renderLight } from '../../../lib/testing/lightContrast';
import { QwixxSheetCard } from './QwixxSheetCard';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const nothing = () => {};
let cleanUp = nothing;
afterEach(() => cleanUp());

describe('QwixxSheetCard in light mode (#2368)', () => {
  it.each([true, false])('the title is readable, sheet in use: %s', (isCurrent) => {
    cleanUp = renderLight(
      <QwixxSheetCard
        type="classic"
        isCurrent={isCurrent}
        presetIndex={0}
        onChoose={nothing}
        onShowRules={nothing}
        onSelectPreset={nothing}
        onReroll={nothing}
      />,
    );
    const title = document.querySelector('.MuiTypography-subtitle1')!;
    expect(contrastOf(title)).toBeGreaterThanOrEqual(4.5);
  });
});
