/** Text and variant of the buttons in a dialog's action row, in DOM order: `['Close: text', …]`. */
export const dialogButtons = (): string[] =>
  [...document.querySelectorAll('.MuiDialogActions-root button')].map((button) => {
    const variant = ['contained', 'outlined', 'text'].find((v) =>
      button.classList.contains(`MuiButton-${v}`),
    );
    const colour = [...button.classList].find((c) => /^MuiButton-color(?!Primary)/.test(c));
    return `${button.textContent}: ${variant}${colour ? ` ${colour}` : ''}`;
  });
