// @vitest-environment happy-dom
import {
  Accordion,
  AccordionSummary,
  Alert,
  AppBar,
  Button,
  Card,
  Dialog,
  Drawer,
  Menu,
  Paper,
  ToggleButton,
} from '@mui/material';
import { ThemeProvider } from '@mui/material/styles';
import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import { mountForTests } from './testing/mountForTests';
import { baseTheme } from './theme';
import { createTvTheme } from './themeTv';

describe.each([
  ['app', baseTheme],
  ['TV', createTvTheme()],
])('corners in the %s theme (DESIGN.md §5)', (_name, theme) => {
  const mount = mountForTests();

  /** Radius of the top left corner of the first element of a class, as the browser resolves it. */
  const corner = async (element: ReactElement, selector: string) => {
    await mount(<ThemeProvider theme={theme}>{element}</ThemeProvider>);
    const style = getComputedStyle(document.querySelector(selector)!);
    return style.borderTopLeftRadius || style.borderRadius;
  };

  it.each([
    ['a box', <Paper />, '.MuiPaper-root', '20px'],
    ['an outlined box', <Paper variant="outlined" />, '.MuiPaper-root', '20px'],
    ['a box with its own radius', <Paper sx={{ borderRadius: 2 }} />, '.MuiPaper-root', '8px'],
    ['a card', <Card />, '.MuiCard-root', '20px'],
    ['a message', <Alert />, '.MuiAlert-root', '12px'],
    ['a button', <Button />, '.MuiButton-root', '12px'],
    ['a toggle button', <ToggleButton value="a" />, '.MuiToggleButton-root', '12px'],
    ['a dialog', <Dialog open />, '.MuiDialog-paper', '20px'],
    ['a menu', <Menu open anchorEl={document.body} />, '.MuiMenu-paper', '12px'],
  ])('rounds %s', async (_what, element, selector, radius) => {
    expect(await corner(element, selector)).toBe(radius);
  });

  it.each([
    ['a square box', <Paper square />, '.MuiPaper-root'],
    ['a square message', <Alert square />, '.MuiAlert-root'],
    ['the app bar', <AppBar />, '.MuiAppBar-root'],
    ['a drawer', <Drawer open />, '.MuiDrawer-paper'],
  ])('leaves %s without corners', async (_what, element, selector) => {
    expect(await corner(element, selector)).not.toMatch(/[1-9]/);
  });

  it('leaves accordions as they were: a stack of them has no gaps between the rows', async () => {
    const row = (key: string) => (
      <Accordion key={key}>
        <AccordionSummary />
        text
      </Accordion>
    );
    await mount(<ThemeProvider theme={theme}>{['a', 'b', 'c'].map(row)}</ThemeProvider>);
    const middle = getComputedStyle(document.querySelectorAll('.MuiAccordion-root')[1]);
    expect(middle.borderTopLeftRadius || middle.borderRadius).not.toMatch(/[1-9]/);
  });
});
