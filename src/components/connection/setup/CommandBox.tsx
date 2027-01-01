import React from 'react';
import { Box, IconButton, Tooltip } from '@mui/material';
import CheckIcon from '@mui/icons-material/CheckRounded';
import ContentCopyIcon from '@mui/icons-material/ContentCopyRounded';
import { useTranslation } from 'react-i18next';
import { useCopyToClipboard } from '../../../hooks/useCopyToClipboard';
import { setupCodeSx } from './setupCodeSx';

interface CommandBoxProps {
  text: string;
  /** After the text was copied, with the button or by hand. */
  onCopied?: () => void;
  children?: React.ReactNode;
}

/** A command, token or file name with a copy button. */
export const CommandBox: React.FC<CommandBoxProps> = ({ text, onCopied, children }) => {
  const { t } = useTranslation();
  const { copied, copy } = useCopyToClipboard();
  const label = t(copied ? 'server.setup.copied' : 'server.setup.copy');
  return (
    <Box sx={{ ...setupCodeSx, py: 0.5, pr: 0.5, display: 'flex', alignItems: 'center', gap: 0.5 }}>
      <Box
        component="code"
        onCopy={onCopied}
        sx={{ flex: 1, minWidth: 0, py: 1, fontFamily: 'inherit' }}
      >
        {text}
      </Box>
      <Tooltip title={label}>
        <IconButton
          aria-label={label}
          onClick={async () => {
            if (await copy(text)) onCopied?.();
          }}
          color={copied ? 'success' : 'default'}
        >
          {copied ? <CheckIcon fontSize="small" /> : <ContentCopyIcon fontSize="small" />}
        </IconButton>
      </Tooltip>
      {children}
    </Box>
  );
};
