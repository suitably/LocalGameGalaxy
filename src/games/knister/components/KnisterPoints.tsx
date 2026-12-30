import React from 'react';
import {
  alpha,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
  Chip,
  Box,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { KNISTER_POINTS } from '../logic/knisterScoring';

const COMBOS = Object.entries(KNISTER_POINTS);

/** What a row, column or diagonal is worth, with an example each; part of the rules dialog. */
export const KnisterPoints: React.FC = () => {
  const { t } = useTranslation();

  return (
    <>
      <Box
        sx={{
          my: 2,
          p: 1.5,
          bgcolor: (theme) => alpha(theme.palette.primary.main, 0.12),
          borderRadius: 2,
          border: 1,
          borderColor: 'primary.main',
        }}
      >
        <Typography variant="body2" sx={{ color: 'primary.text', fontWeight: 600 }}>
          ★ {t('games.knister.diagonal_bonus_hint')}
        </Typography>
      </Box>

      {/* Narrow cells: the German names must fit a phone of 360 px without scrolling sideways. */}
      <Table
        size="small"
        sx={{ '& th, & td': { px: 0.75, hyphens: 'auto', overflowWrap: 'anywhere' } }}
      >
        <TableHead>
          <TableRow>
            <TableCell sx={{ fontWeight: 'bold' }}>{t('games.knister.combination')}</TableCell>
            <TableCell sx={{ fontWeight: 'bold' }}>{t('games.knister.example')}</TableCell>
            <TableCell align="right" sx={{ fontWeight: 'bold', whiteSpace: 'nowrap' }}>
              {t('games.knister.points')}
            </TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {COMBOS.map(([type, points]) => (
            <TableRow key={type} sx={{ '&:last-child td': { border: 0 } }}>
              <TableCell sx={{ fontWeight: 600 }}>{t(`games.knister.combos.${type}`)}</TableCell>
              <TableCell sx={{ color: 'text.secondary', fontSize: '0.875rem' }}>
                {t(`games.knister.combo_examples.${type}`)}
              </TableCell>
              <TableCell align="right">
                <Chip label={`+${points}`} size="small" color="primary" sx={{ fontWeight: 700 }} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </>
  );
};
