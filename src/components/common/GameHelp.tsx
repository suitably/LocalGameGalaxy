import { useEffect, useState, type ReactNode } from 'react';
import { List, ListItem, ListItemText } from '@mui/material';
import InfoIcon from '@mui/icons-material/InfoRounded';
import { useTranslation } from 'react-i18next';
import { useHeaderLayout } from '../../context/headerLayoutContextCore';
import { howToPlayItem } from './howToPlayItem';
import { InfoDialog } from './InfoDialog';

interface GameHelpProps {
  /** Translation key prefix with `rules` (string array). */
  i18nKey: string;
  /** Shown below the rules, e.g. a table of points. */
  children?: ReactNode;
}

/** How-to-play dialog, for screens that open it from their own header menu item. */
export function GameHelpDialog({
  i18nKey,
  open,
  onClose,
  children,
}: GameHelpProps & { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const rules = t(`${i18nKey}.rules`, { returnObjects: true }) as unknown;

  return (
    <InfoDialog
      open={open}
      onClose={onClose}
      title={t('common.how_to_play')}
      icon={<InfoIcon color="primary" />}
    >
      <List sx={{ py: 0 }}>
        {Array.isArray(rules)
          ? rules.map((rule) => (
              <ListItem key={String(rule)} sx={{ px: 0, py: 0.75 }}>
                <ListItemText primary={String(rule)} />
              </ListItem>
            ))
          : null}
      </List>
      {children}
    </InfoDialog>
  );
}

/**
 * Header item "How to play" plus its dialog. Sets the header menu items, so render it only on
 * screens that do not register their own items; those use `howToPlayItem` and `GameHelpDialog`.
 */
export function GameHelp({ i18nKey, children }: GameHelpProps) {
  const { t } = useTranslation();
  const { setMenuItems } = useHeaderLayout();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setMenuItems([howToPlayItem(t, () => setOpen(true), { showAlways: true })]);
    return () => setMenuItems([]);
  }, [t, setMenuItems]);

  return (
    <GameHelpDialog i18nKey={i18nKey} open={open} onClose={() => setOpen(false)}>
      {children}
    </GameHelpDialog>
  );
}
