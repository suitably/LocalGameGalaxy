/**
 * Asks a guest once for a name while the app made one up [ID: COMP-PARTY-NAME-PROMPT]
 *
 * In the page, not a dialog: the lobby and the code for the host stay in reach, and a game that
 * starts meanwhile is not held up.
 */
import React, { useState } from 'react';
import { Box, Button, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { isGeneratedPlayerName } from '../../../modules/party';
import type { PartyLobbyController } from '../hooks/usePartyLobbyController';

type PromptLobby = Pick<PartyLobbyController, 'amIHost' | 'playerName' | 'saveName'>;

export const PartyNamePrompt: React.FC<{ lobby: PromptLobby }> = ({ lobby }) => {
  const { t } = useTranslation();
  const { amIHost, playerName, saveName } = lobby;
  const [asked, setAsked] = useState(() => storage.get(STORAGE_KEYS.PARTY_NAME_ASKED) === '1');
  const [typed, setTyped] = useState<string | null>(null);
  if (amIHost || asked || !isGeneratedPlayerName(playerName)) return null;
  const value = typed ?? playerName;

  const done = () => {
    storage.set(STORAGE_KEYS.PARTY_NAME_ASKED, '1');
    setAsked(true);
  };

  return (
    <Box
      component="form"
      onSubmit={(e: React.FormEvent) => {
        e.preventDefault();
        if (!value.trim()) return;
        saveName(value);
        done();
      }}
      sx={{ p: 2, mb: 2, borderRadius: 3, border: '1px solid', borderColor: 'primary.main' }}
    >
      <Typography variant="subtitle1" fontWeight={800} mb={1.5}>
        {t('party.enterName')}
      </Typography>
      <TextField
        fullWidth
        size="small"
        label={t('party.nameInputLabel')}
        helperText={t('party.nameHint')}
        value={value}
        onChange={(e) => setTyped(e.target.value)}
        onFocus={(e) => e.target.select()}
        slotProps={{ htmlInput: { maxLength: 20, autoComplete: 'nickname' } }}
      />
      <Box display="flex" justifyContent="flex-end" gap={1} mt={1}>
        <Button onClick={done} sx={{ minHeight: 44 }}>
          {t('common.skip')}
        </Button>
        <Button type="submit" variant="contained" disabled={!value.trim()} sx={{ minHeight: 44 }}>
          {t('common.save')}
        </Button>
      </Box>
    </Box>
  );
};
