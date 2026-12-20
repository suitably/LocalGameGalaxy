import { useEffect, useState } from 'react';
import { List, ListItem, ListItemText } from '@mui/material';
import InfoOutlinedIcon from '@mui/icons-material/InfoRounded';
import { useTranslation } from 'react-i18next';
import { useHeaderLayout } from '../../context/headerLayoutContextCore';
import { InfoDialog } from './InfoDialog';

interface GameHelpProps {
  /** Translation key prefix with `title` (string) and `rules` (string array). */
  i18nKey: string;
}

/**
 * Header "Info" item plus a how-to-play dialog. Sets the header menu items, so render it only
 * on screens that do not register their own items.
 */
export function GameHelp({ i18nKey }: GameHelpProps) {
  const { t } = useTranslation();
  const { setMenuItems } = useHeaderLayout();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setMenuItems([
      {
        label: t('common.a11y.info', 'Info'),
        icon: <InfoOutlinedIcon />,
        action: () => setOpen(true),
        showAlways: true,
      },
    ]);
    return () => setMenuItems([]);
  }, [t, setMenuItems]);

  const rules = t(`${i18nKey}.rules`, { returnObjects: true }) as unknown;

  return (
    <InfoDialog
      open={open}
      onClose={() => setOpen(false)}
      title={t(`${i18nKey}.title`)}
      icon={<InfoOutlinedIcon color="primary" />}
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
    </InfoDialog>
  );
}
