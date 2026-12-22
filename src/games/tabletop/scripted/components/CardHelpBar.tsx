/**
 * Who helps whom at this device [ID: COMP-TABLETOP-SCRIPT-HELP-BAR]
 *
 * The helped player sees who can see their cards, with one tap to stop. A helper switches between
 * the own hand (or the table) and the hands they were asked to help with.
 */
import React from 'react';
import { Alert, Button, Stack, ToggleButton, ToggleButtonGroup } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { CardHelp } from '../hooks/useCardHelp';

/** Toggle value of the own hand / the table (player ids are never empty). */
const OWN = '';

export const CardHelpBar: React.FC<{ help: CardHelp; seated: boolean }> = ({ help, seated }) => {
  const { t } = useTranslation();
  const shown = help.helped.find((p) => p.id === help.helpedId);
  if (help.helperName === null && help.helped.length === 0) return null;
  return (
    <Stack gap={0.5} sx={{ px: 1, pt: 0.5, flexShrink: 0 }}>
      {help.helperName !== null && (
        <Alert
          severity="warning"
          action={
            <Button color="inherit" onClick={() => help.grant(null)}>
              {t('games.tabletop.scripted.help.stop')}
            </Button>
          }
        >
          {t('games.tabletop.scripted.help.granted', { name: help.helperName })}
        </Alert>
      )}
      {help.helped.length > 0 && (
        <ToggleButtonGroup
          exclusive
          fullWidth
          color="primary"
          value={help.helpedId ?? OWN}
          onChange={(_, next: string | null) => next !== null && help.show(next || null)}
          aria-label={t('games.tabletop.scripted.help.switch')}
        >
          <ToggleButton value={OWN}>
            {t(seated ? 'games.tabletop.scripted.help.mine' : 'games.tabletop.scripted.help.table')}
          </ToggleButton>
          {help.helped.map((p) => (
            <ToggleButton key={p.id} value={p.id}>
              {t(
                p.active
                  ? 'games.tabletop.scripted.help.handTurn'
                  : 'games.tabletop.scripted.help.hand',
                { name: p.name },
              )}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      )}
      {shown && (
        <Alert severity="info" role="status" sx={{ py: 0 }}>
          {t('games.tabletop.scripted.help.helping', { name: shown.name })}
        </Alert>
      )}
    </Stack>
  );
};
