import React, { useState } from 'react';
import { Box, Button, Collapse, Typography } from '@mui/material';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import { useTranslation } from 'react-i18next';
import { formatDate } from '../../lib/utils/formatDate';
import {
  shortVersion,
  splitHighlights,
  splitLead,
  type Release,
  type ReleaseItem,
} from '../../lib/whatsNew/releases';

const ItemList: React.FC<{ items: ReleaseItem[]; german: boolean }> = ({ items, german }) => (
  <Box component="ul" sx={{ m: 0, pl: 2.5, display: 'flex', flexDirection: 'column', gap: 1 }}>
    {items.map((item) => {
      const { lead, rest } = splitLead(german ? item.de : item.en);
      return (
        <Typography key={item.en} component="li" variant="body2">
          {lead && <strong>{lead} </strong>}
          {rest}
        </Typography>
      );
    })}
  </Box>
);

/** One release: version and date, up to three highlights, the rest behind a row with their number. */
export const WhatsNewRelease: React.FC<{ release: Release }> = ({ release }) => {
  const { t, i18n } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const language = i18n.resolvedLanguage ?? i18n.language;
  const german = language.startsWith('de');
  const { top, rest } = splitHighlights(release);

  return (
    <Box component="section">
      <Box sx={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: 1, mb: 1 }}>
        <Typography variant="subtitle1" component="h3" fontWeight={700}>
          {t('whats_new.version', { version: shortVersion(release.version) })}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {formatDate(release.date, language, { dateStyle: 'medium', timeZone: 'UTC' })}
        </Typography>
      </Box>
      <ItemList items={top} german={german} />
      {rest.length > 0 && (
        <>
          <Button
            color="inherit"
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded}
            endIcon={
              <ExpandMoreRoundedIcon sx={{ transform: expanded ? 'rotate(180deg)' : 'none' }} />
            }
            sx={{ mt: 0.5, px: 1, ml: -1, minHeight: 44, textAlign: 'left' }}
          >
            {t('whats_new.more', { count: rest.length })}
          </Button>
          <Collapse in={expanded} unmountOnExit>
            <ItemList items={rest} german={german} />
          </Collapse>
        </>
      )}
    </Box>
  );
};
