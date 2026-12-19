import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { IconButton } from '@mui/material';
import type { ReactElement, ReactNode } from 'react';
import { NumberStepper, type NumberStepperProps } from './NumberStepper';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (_key: string, def?: string) => def ?? _key }),
}));

const buttons = (html: string) => html.match(/<button[^>]*>/g) ?? [];

type ClickProps = { onClick?: () => void; children?: ReactNode };

/** Calls the component as a function (hooks are mocked) and returns the two button handlers. */
function handlers(props: NumberStepperProps): [() => void, () => void] {
  const found: Array<() => void> = [];
  const walk = (node: ReactNode) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(walk);
    const el = node as ReactElement<ClickProps>;
    if (el.type === IconButton && el.props.onClick) found.push(el.props.onClick);
    walk(el.props?.children);
  };
  walk(NumberStepper(props) as ReactElement);
  return [found[0], found[1]];
}

describe('NumberStepper', () => {
  it('calls onChange with value -/+ step', () => {
    const onChange = vi.fn();
    const [dec, inc] = handlers({ value: 5, step: 2, onChange });
    dec();
    inc();
    expect(onChange).toHaveBeenNthCalledWith(1, 3);
    expect(onChange).toHaveBeenNthCalledWith(2, 7);
  });

  it('clamps to min and max', () => {
    const onChange = vi.fn();
    handlers({ value: 2, min: 1, max: 3, step: 5, onChange }).forEach((h) => h());
    expect(onChange).toHaveBeenNthCalledWith(1, 1);
    expect(onChange).toHaveBeenNthCalledWith(2, 3);
  });

  it('renders the value with accessible button names and a polite live region', () => {
    const html = renderToStaticMarkup(<NumberStepper value={3} onChange={() => {}} />);
    expect(html).toContain('aria-label="Decrease"');
    expect(html).toContain('aria-label="Increase"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('>3<');
  });

  it('uses custom labels', () => {
    const html = renderToStaticMarkup(
      <NumberStepper value={1} onChange={() => {}} decrementLabel="Less" incrementLabel="More" />,
    );
    expect(html).toContain('aria-label="Less"');
    expect(html).toContain('aria-label="More"');
  });

  it('disables the decrement button at min and the increment button at max', () => {
    const [dec, inc] = buttons(
      renderToStaticMarkup(<NumberStepper value={1} min={1} max={5} onChange={() => {}} />),
    );
    expect(dec).toContain('disabled');
    expect(inc).not.toContain('disabled');
    const [dec2, inc2] = buttons(
      renderToStaticMarkup(<NumberStepper value={5} min={1} max={5} onChange={() => {}} />),
    );
    expect(dec2).not.toContain('disabled');
    expect(inc2).toContain('disabled');
  });

  it('disables both buttons when disabled', () => {
    const all = buttons(
      renderToStaticMarkup(<NumberStepper value={2} disabled onChange={() => {}} />),
    );
    expect(all.every((b) => b.includes('disabled'))).toBe(true);
  });
});
