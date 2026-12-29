import { Box, type SxProps, type Theme } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import nexumiaBanner from '../../assets/nexumia-banner.svg';
import nexumiaBannerInk from '../../assets/nexumia-banner-ink.svg';

/**
 * The mark with the word "Nexumia" (DESIGN.md §8.1): light on dark, ink in light mode [ID: COMP-NEXUMIA-BANNER]
 *
 * A contrast theme of the system replaces the colour of the page but not that of an image, so there
 * the system's scheme decides, not the colour mode of the app (#2335).
 */
export function NexumiaBanner({ sx }: { sx?: SxProps<Theme> }) {
  const isLight = useTheme().palette.mode === 'light';
  return (
    // Only the image takes part in the layout around it: a `source` counts as an item of a flexbox too.
    <Box component="picture" sx={{ display: 'contents', '& source': { display: 'none' } }}>
      <source
        media="(forced-colors: active) and (prefers-color-scheme: light)"
        srcSet={nexumiaBannerInk}
      />
      <source
        media="(forced-colors: active) and (prefers-color-scheme: dark)"
        srcSet={nexumiaBanner}
      />
      <Box component="img" src={isLight ? nexumiaBannerInk : nexumiaBanner} alt="Nexumia" sx={sx} />
    </Box>
  );
}
