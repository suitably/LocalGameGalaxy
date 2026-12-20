import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { CopyLinkButton, QrCodeBox, ShareLinkBlock } from './ShareLinkBlock';

vi.mock('react-i18next', async () => {
  const { localeT } = await import('../../lib/testing/localeT');
  return { useTranslation: () => ({ t: localeT('en') }) };
});

const URL = 'https://example.test/#/join?room=AB';

describe('QrCodeBox', () => {
  it('renders an accessible QR code svg', () => {
    const html = renderToStaticMarkup(<QrCodeBox value={URL} size={120} label="Join" />);
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="Join"');
    expect(html).toContain('<svg');
  });

  it('falls back to the translated label', () => {
    expect(renderToStaticMarkup(<QrCodeBox value={URL} />)).toContain('aria-label="QR code"');
  });
});

describe('CopyLinkButton', () => {
  it('shows the copy label, or the copied label when copied', () => {
    expect(renderToStaticMarkup(<CopyLinkButton url={URL} />)).toContain('Copy link');
    expect(renderToStaticMarkup(<CopyLinkButton url={URL} copied />)).toContain('Copied');
  });
});

describe('ShareLinkBlock', () => {
  it('renders QR, children and a copy button', () => {
    const html = renderToStaticMarkup(
      <ShareLinkBlock url={URL}>
        <span>room AB</span>
      </ShareLinkBlock>,
    );
    expect(html).toContain('<svg');
    expect(html).toContain('room AB');
    expect(html).toContain('Copy link');
  });

  it('renders the url in a read-only field with a copy icon button', () => {
    const html = renderToStaticMarkup(<ShareLinkBlock url={URL} copyControl="field" />);
    expect(html).toContain('readOnly');
    expect(html).toContain(URL);
    expect(html).toContain('aria-label="Copy"');
  });
});
