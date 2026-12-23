import React, { useState } from 'react';
import { TextField } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { getCustomInviteOrigin, setCustomInviteOrigin } from '../../../../lib/inviteOrigin';
import { shareOrigin } from '../../../../lib/secondScreen';

/** The address QR codes and invite links start with; empty: this app's own (#1268). */
export const InviteAddressField: React.FC = () => {
  const { t } = useTranslation();
  const [value, setValue] = useState(getCustomInviteOrigin);
  return (
    <TextField
      size="small"
      fullWidth
      type="url"
      label={t('settings.invite_address_label')}
      placeholder={shareOrigin()}
      value={value}
      onChange={(e) => {
        setValue(e.target.value);
        setCustomInviteOrigin(e.target.value);
      }}
      onBlur={() => setValue(getCustomInviteOrigin())}
      helperText={t('settings.invite_address_hint')}
    />
  );
};
