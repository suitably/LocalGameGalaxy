/**
 * The two live regions that announce toasts [ID: COMP-LIVE-REGIONS]
 *
 * They hang beside `<body>`, not inside it: an open MUI dialog sets `aria-hidden` on every other
 * child of `<body>` (the app root included), and a hidden live region says nothing. Both stay
 * mounted, so only their text changes.
 */
import React, { useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Box } from '@mui/material';
import { visuallyHidden } from '../../lib/visuallyHidden';

interface LiveRegionsProps {
  polite: React.ReactNode;
  assertive: React.ReactNode;
}

export const LiveRegions: React.FC<LiveRegionsProps> = ({ polite, assertive }) => {
  const [host] = useState(() => document.createElement('div'));
  useLayoutEffect(() => {
    document.documentElement.appendChild(host);
    return () => host.remove();
  }, [host]);
  return createPortal(
    <>
      <Box role="status" sx={visuallyHidden}>
        {polite}
      </Box>
      <Box role="alert" sx={visuallyHidden}>
        {assertive}
      </Box>
    </>,
    host,
  );
};
