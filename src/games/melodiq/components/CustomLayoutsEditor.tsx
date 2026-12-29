import React, { useId, useState } from 'react';
import { Box, Typography, TextField, FormHelperText, IconButton, Button } from '@mui/material';
import CloseIcon from '@mui/icons-material/CloseRounded';
import { useTranslation } from 'react-i18next';
import { laneRuleProblem } from '../gameplay/logic/stageLanes';

interface CustomLayoutsEditorProps {
  layouts: Record<number, string>;
  onChange: (layouts: Record<number, string>) => void;
}

/** Singer lanes on the stage per player count (rules: `laneRuleProblem`, e.g. "2.2" = two rows of two). */
export const CustomLayoutsEditor: React.FC<CustomLayoutsEditorProps> = ({ layouts, onChange }) => {
  const { t } = useTranslation();
  const [newPlayerCount, setNewPlayerCount] = useState('');
  const [newLayoutStr, setNewLayoutStr] = useState('');

  const errorId = useId();
  /** An empty field is not an error: the stage arranges the lanes itself. */
  const problemOf = (rule: string, singers: number) =>
    rule === '' ? null : laneRuleProblem(rule, singers);
  /** Below the whole row: beside the label a phone has no room for the text. */
  const errorText = (problem: ReturnType<typeof problemOf>, singers: number, id: string) =>
    problem && (
      <FormHelperText error id={id}>
        {problem.kind === 'tooFew'
          ? t('melodiq.settings_panel.layout_too_few', { places: problem.places, singers })
          : t('melodiq.settings_panel.layout_invalid')}
      </FormHelperText>
    );

  /** NaN while the number of players is empty: then only the form of the rule is checked. */
  const newCount = parseInt(newPlayerCount);
  const newProblem = problemOf(newLayoutStr, newCount);

  const handleDelete = (playerCount: number) => {
    const updated = { ...layouts };
    delete updated[playerCount];
    onChange(updated);
  };

  const handleAdd = () => {
    if (newCount > 0 && newLayoutStr !== '' && !newProblem) {
      onChange({ ...layouts, [newCount]: newLayoutStr });
      setNewPlayerCount('');
      setNewLayoutStr('');
    }
  };

  return (
    <Box>
      <Typography variant="subtitle2" gutterBottom>
        {t('melodiq.settings_panel.custom_layouts')}
      </Typography>
      <Typography variant="caption" color="text.secondary" display="block" gutterBottom>
        {t('melodiq.settings_panel.custom_layouts_desc')}
      </Typography>
      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, mb: 1 }}>
        {Object.entries(layouts || {}).map(([countStr, layout]) => {
          const count = parseInt(countStr);
          const problem = problemOf(layout, count);
          return (
            <Box key={count}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <Typography sx={{ width: 80 }}>
                  {count} {t('melodiq.settings_panel.players')}:
                </Typography>
                <TextField
                  size="small"
                  value={layout}
                  onChange={(e) => onChange({ ...layouts, [count]: e.target.value.trim() })}
                  error={!!problem}
                  sx={{ flex: 1 }}
                  slotProps={{
                    htmlInput: {
                      'aria-label': `${count} ${t('melodiq.settings_panel.players')}`,
                      'aria-describedby': problem ? `${errorId}-${count}` : undefined,
                    },
                  }}
                />
                <IconButton
                  aria-label={t('common.delete')}
                  size="small"
                  color="error"
                  onClick={() => handleDelete(count)}
                >
                  <CloseIcon fontSize="small" />
                </IconButton>
              </Box>
              {errorText(problem, count, `${errorId}-${count}`)}
            </Box>
          );
        })}
      </Box>
      <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
        <TextField
          size="small"
          label={t('melodiq.settings_panel.players')}
          type="number"
          value={newPlayerCount}
          onChange={(e) => setNewPlayerCount(e.target.value)}
          sx={{ width: 120 }}
        />
        <TextField
          size="small"
          label={t('melodiq.settings_panel.layout_example')}
          value={newLayoutStr}
          onChange={(e) => setNewLayoutStr(e.target.value.trim())}
          error={!!newProblem}
          slotProps={{
            htmlInput: {
              'aria-describedby': newProblem ? `${errorId}-new` : undefined,
            },
          }}
          sx={{ flex: '1 1 160px' }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.stopPropagation();
              handleAdd();
            }
          }}
        />
        <Button variant="contained" size="small" onClick={handleAdd}>
          {t('melodiq.settings_panel.add')}
        </Button>
      </Box>
      {errorText(newProblem, newCount, `${errorId}-new`)}
    </Box>
  );
};
