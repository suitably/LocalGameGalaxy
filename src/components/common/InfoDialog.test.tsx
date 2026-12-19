import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { InfoDialog } from './InfoDialog';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, def?: string) => def ?? key }),
}));

// MUI Dialog renders through a portal, which is empty during server rendering.
vi.mock('@mui/material', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@mui/material')>()),
  Dialog: ({ open, children }: { open: boolean; children: ReactNode }) =>
    open ? <div role="dialog">{children}</div> : null,
}));

function render(open: boolean, closeLabel?: string) {
  return renderToStaticMarkup(
    <ThemeProvider theme={createTheme()}>
      <InfoDialog open={open} onClose={() => {}} title="Rules" closeLabel={closeLabel}>
        <p>Roll the dice</p>
      </InfoDialog>
    </ThemeProvider>,
  );
}

describe('InfoDialog', () => {
  it('renders title, content and the default close button when open', () => {
    const html = render(true);
    expect(html).toContain('Rules');
    expect(html).toContain('Roll the dice');
    expect(html).toContain('>common.close<');
  });

  it('uses a custom close label', () => {
    expect(render(true, 'Got it')).toContain('>Got it<');
  });

  it('renders nothing when closed', () => {
    expect(render(false)).not.toContain('Rules');
  });
});
