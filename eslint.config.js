import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';
import { defineConfig, globalIgnores } from 'eslint/config';

const nativeDialogGlobals = [
  {
    name: 'confirm',
    message:
      'Use ConfirmDialog (src/components/common/ConfirmDialog) or MUI Dialog instead of native window.confirm.',
  },
  {
    name: 'prompt',
    message: 'Use custom MUI Dialog instead of native window.prompt.',
  },
  {
    name: 'alert',
    message: 'Use MUI Snackbar or Dialog instead of native window.alert.',
  },
];

const nativeDialogProperties = [
  {
    object: 'window',
    property: 'confirm',
    message:
      'Use ConfirmDialog (src/components/common/ConfirmDialog) or MUI Dialog instead of native window.confirm.',
  },
  {
    object: 'window',
    property: 'prompt',
    message: 'Use custom MUI Dialog instead of native window.prompt.',
  },
  {
    object: 'window',
    property: 'alert',
    message: 'Use MUI Snackbar or Dialog instead of native window.alert.',
  },
];

const RAW_STORAGE_MESSAGE =
  'Use storage / sessionStorageSafe from src/lib/storage instead of the raw Web Storage API.';

export default defineConfig([
  globalIgnores(['dist', 'dev-dist', 'android', 'node_modules', '.claude']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'warn',
      'react-refresh/only-export-components': 'warn',
      'no-empty': 'warn',
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      'react-hooks/set-state-in-effect': 'warn',
      '@typescript-eslint/ban-ts-comment': 'warn',
      'no-case-declarations': 'warn',
      'no-useless-escape': 'warn',
      'prefer-const': 'warn',
      'react-hooks/preserve-manual-memoization': 'warn',
      'react-hooks/immutability': 'warn',
      'react-hooks/purity': 'warn',
      'react-hooks/refs': 'warn',
      'no-alert': 'error',
      'no-restricted-globals': ['error', ...nativeDialogGlobals],
      'no-restricted-properties': ['error', ...nativeDialogProperties],
      'max-lines': ['warn', { max: 300, skipBlankLines: true, skipComments: true }],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '../guessart/**',
                '../garticphone/**',
                '../melodiq/**',
                '../werewolf/**',
                '../imposter/**',
                '../cards/**',
                '../sudoku/**',
                '../wordle/**',
                '../knister/**',
                '../qwixx/**',
                '../storyteller/**',
                '../../guessart/**',
                '../../garticphone/**',
                '../../melodiq/**',
                '../../werewolf/**',
                '../../imposter/**',
                '../../cards/**',
                '../../sudoku/**',
                '../../wordle/**',
                '../../knister/**',
                '../../qwixx/**',
                '../../storyteller/**',
              ],
              message:
                'Cross-game imports are forbidden! Shared code must reside in src/modules/*, src/components/*, or src/lib/*.',
            },
            {
              group: ['**/games/melodiq/components/**', '**/games/melodiq/hooks/**'],
              message:
                'Import from the public entry point "src/games/melodiq" instead of internal directories.',
            },
            {
              group: ['**/games/werewolf/components/**', '**/games/werewolf/hooks/**'],
              message:
                'Import from the public entry point "src/games/werewolf" instead of internal directories.',
            },
            {
              group: ['**/games/imposter/components/**', '**/games/imposter/hooks/**'],
              message:
                'Import from the public entry point "src/games/imposter" instead of internal directories.',
            },
            {
              group: ['**/games/guessart/components/**', '**/games/guessart/hooks/**'],
              message:
                'Import from the public entry point "src/games/guessart" instead of internal directories.',
            },
            {
              group: [
                '**/lib/webrtc/*HostContext',
                '**/lib/webrtc/*HostManager',
                '**/lib/webrtc/useWebRTCClient',
              ],
              message:
                'Import from the public entry point "src/lib/webrtc" instead of internal files.',
            },
          ],
        },
      ],
    },
  },
  {
    // Storage goes through src/lib/storage.ts (AGENTS.md §4): no raw access in production source.
    files: ['src/**/*.{ts,tsx}'],
    ignores: [
      'src/lib/storage.ts',
      'src/lib/storageCore.ts',
      'src/**/*.{test,spec}.{ts,tsx}',
      'src/**/__tests__/**',
      'src/**/testing/**',
    ],
    rules: {
      'no-restricted-globals': [
        'error',
        ...nativeDialogGlobals,
        { name: 'localStorage', message: RAW_STORAGE_MESSAGE },
        { name: 'sessionStorage', message: RAW_STORAGE_MESSAGE },
      ],
      'no-restricted-properties': [
        'error',
        ...nativeDialogProperties,
        ...['window', 'globalThis', 'self'].flatMap((object) =>
          ['localStorage', 'sessionStorage'].map((property) => ({
            object,
            property,
            message: RAW_STORAGE_MESSAGE,
          })),
        ),
      ],
    },
  },
  {
    // Production source goes through src/lib/logger.ts; tests and the logger itself may use the console.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/**/*.test.{ts,tsx}', 'src/lib/logger.ts'],
    rules: {
      'no-console': ['warn', { allow: ['warn', 'error'] }],
    },
  },
]);
