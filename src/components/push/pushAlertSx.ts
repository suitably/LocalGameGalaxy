/** On a narrow screen the action button wraps below the text instead of squeezing it. */
export const pushAlertSx = {
  borderRadius: 2,
  width: '100%',
  flexWrap: 'wrap',
  '& .MuiAlert-message': { flex: '1 1 10rem', minWidth: 0 },
  '& .MuiAlert-action': { ml: 'auto', pl: 1, pt: 0, alignItems: 'center' },
} as const;
