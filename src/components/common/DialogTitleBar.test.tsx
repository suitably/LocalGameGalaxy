import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { DialogTitleBar } from './DialogTitleBar';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, def?: string) => def ?? key }),
}));

describe('DialogTitleBar', () => {
  it('renders title, subtitle and a labelled close button', () => {
    const html = renderToStaticMarkup(
      <DialogTitleBar title="Rules" subtitle="Short" onClose={() => {}} />,
    );
    expect(html).toContain('Rules');
    expect(html).toContain('Short');
    expect(html).toContain('aria-label="common.close"');
  });

  it('uses a custom close label and omits the subtitle when absent', () => {
    const html = renderToStaticMarkup(
      <DialogTitleBar title="Pick" closeLabel="Cancel" onClose={() => {}} />,
    );
    expect(html).toContain('aria-label="Cancel"');
    expect(html).not.toContain('MuiTypography-caption');
  });
});
