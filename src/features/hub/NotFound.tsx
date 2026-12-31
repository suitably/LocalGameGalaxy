/**
 * Page for an address the app does not know, e.g. an old or mistyped link [ID: COMP-NOT-FOUND]
 */
import { Box, Button, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { usePageTitle } from '../../context/titleContextCore';

export function NotFound() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  usePageTitle(t('hub.notFound.title'));
  return (
    <Box sx={{ m: 'auto', p: 3, maxWidth: 480, textAlign: 'center' }}>
      <Typography variant="h4" component="h2" gutterBottom>
        {t('hub.notFound.title')}
      </Typography>
      <Typography color="text.secondary" sx={{ mb: 3 }}>
        {t('hub.notFound.hint')}
      </Typography>
      <Button variant="contained" size="large" onClick={() => navigate('/')}>
        {t('hub.notFound.toGames')}
      </Button>
    </Box>
  );
}
