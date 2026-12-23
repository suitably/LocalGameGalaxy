import React, { useState } from 'react';
import { Box, Button, Collapse, Typography } from '@mui/material';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import { useTranslation } from 'react-i18next';
import { usePartyRoomHealth } from '../../../../modules/party';
import { ShareLinkBlock } from '../../../../modules/sharing/ShareLinkBlock';

/**
 * The way in without the party services: straight into Melodiq over a tracker, e.g. the one of a
 * companion server on the same Wi-Fi (Q26). Opens by itself when the services cannot be reached.
 */
export const DirectPhoneLink: React.FC<{ room: string; url: string }> = ({ room, url }) => {
  const { t } = useTranslation();
  // Not `brokerDown`: the host's own QR code opens a star, which hides the outage there
  const { unreachable } = usePartyRoomHealth(room);
  const [chosen, setChosen] = useState<boolean | null>(null);
  const open = chosen ?? unreachable;
  return (
    <Box>
      <Button
        size="small"
        aria-expanded={open}
        onClick={() => setChosen(!open)}
        endIcon={<ExpandMoreRoundedIcon sx={{ transform: open ? 'rotate(180deg)' : 'none' }} />}
        sx={{ minHeight: 44, textAlign: 'left' }}
      >
        {t('melodiq.connect.direct_title')}
      </Button>
      <Collapse in={open} unmountOnExit>
        <Typography variant="body2" color="text.secondary" my={1}>
          {t('melodiq.connect.direct_desc')}
        </Typography>
        <ShareLinkBlock url={url} qrSize={200} copyLabel={t('common.copyLink')} />
      </Collapse>
    </Box>
  );
};
