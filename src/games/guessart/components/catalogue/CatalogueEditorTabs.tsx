import React from 'react';
import { Box, Tab, Tabs } from '@mui/material';
import CategoryRoundedIcon from '@mui/icons-material/CategoryRounded';
import AbcRoundedIcon from '@mui/icons-material/AbcRounded';
import GitHubIcon from '@mui/icons-material/GitHub';
import { useTranslation } from 'react-i18next';

interface CatalogueEditorTabsProps {
  value: number;
  categoryCount: number;
  wordCount: number;
  onChange: (index: number) => void;
}

export const CatalogueEditorTabs: React.FC<CatalogueEditorTabsProps> = ({
  value,
  categoryCount,
  wordCount,
  onChange,
}) => {
  const { t } = useTranslation();
  return (
    <Box sx={{ borderBottom: '1px solid', borderColor: 'divider', px: { xs: 0.5, sm: 2 } }}>
      <Tabs
        value={value}
        aria-label={t('guessart.catalogueEditorTitle')}
        onChange={(_, val) => onChange(val)}
        indicatorColor="primary"
        textColor="primary"
        variant="scrollable"
        scrollButtons="auto"
        allowScrollButtonsMobile
        sx={{
          '& .MuiTab-root': {
            minWidth: { xs: 48, sm: 120 },
            px: { xs: 1, sm: 2 },
            py: 0.8,
            textTransform: 'none',
            fontWeight: 700,
            fontSize: { xs: '0.75rem', sm: '0.875rem' },
          },
        }}
      >
        <Tab
          icon={<CategoryRoundedIcon fontSize="small" />}
          iconPosition="start"
          label={`${t('guessart.catalogueCategories')} (${categoryCount})`}
        />
        <Tab
          icon={<AbcRoundedIcon fontSize="small" />}
          iconPosition="start"
          label={`${t('guessart.catalogueWords')} (${wordCount})`}
        />
        <Tab
          icon={<GitHubIcon fontSize="small" />}
          iconPosition="start"
          label={t('guessart.publishPrTab')}
        />
      </Tabs>
    </Box>
  );
};
