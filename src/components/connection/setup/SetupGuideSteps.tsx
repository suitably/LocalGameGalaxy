import React from 'react';
import { Box, Button } from '@mui/material';
import DownloadIcon from '@mui/icons-material/DownloadRounded';
import OpenInNewIcon from '@mui/icons-material/OpenInNewRounded';
import { useTranslation } from 'react-i18next';
import type { HostVariant } from './hostOptions';
import { setupCodeSx } from './setupCodeSx';
import { SetupSteps } from './SetupSteps';

/** The steps of a ready-made host (app or package), told by its entry in `HOST_VARIANTS`. */
export const SetupGuideSteps: React.FC<{ variant: Extract<HostVariant, { kind: 'guide' }> }> = ({
  variant: { guide, downloads, startFiles, name },
}) => {
  const { t } = useTranslation();
  const text = (step: string) => t(`server.setup.guides.${guide}.${step}`);
  const platform = 'text' in name ? name.text : t(`server.setup.names.${name.key}`);

  return (
    <SetupSteps
      get={{
        text: text('get'),
        content: downloads.length > 0 && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5 }}>
            {downloads.map(({ href, label }, index) => (
              <Button
                key={href}
                variant={index === 0 ? 'contained' : 'outlined'}
                startIcon={label === 'app_source' ? <OpenInNewIcon /> : <DownloadIcon />}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                sx={{ minHeight: 48 }}
              >
                {t(`server.setup.downloads.${label}`, { os: platform })}
              </Button>
            ))}
          </Box>
        ),
      }}
      start={{
        text: text('start'),
        content: startFiles && (
          <Box sx={setupCodeSx}>{startFiles.join(` ${t('server.setup.or')} `)}</Box>
        ),
      }}
      pair={{ text: text('pair') }}
    />
  );
};
