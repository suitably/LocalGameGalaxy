import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';
import { defineConfig, globalIgnores } from 'eslint/config';

const sharedRules = {
  '@typescript-eslint/no-explicit-any': 'warn',
  'no-empty': 'warn',
  '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
  '@typescript-eslint/ban-ts-comment': 'warn',
  'no-case-declarations': 'warn',
  'no-useless-escape': 'warn',
  'prefer-const': 'warn',
  'no-alert': 'error',
  'no-restricted-globals': [
    'error',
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
  ],
  'no-restricted-properties': [
    'error',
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
  ],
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
          message: 'Import from the public entry point "src/lib/webrtc" instead of internal files.',
        },
      ],
    },
  ],
};

const reactRules = {
  'react-refresh/only-export-components': 'warn',
  'react-hooks/set-state-in-effect': 'warn',
  'react-hooks/preserve-manual-memoization': 'warn',
  'react-hooks/immutability': 'warn',
  'react-hooks/purity': 'warn',
  'react-hooks/refs': 'warn',
};

export default defineConfig([
  globalIgnores(['**/dist', 'dev-dist', 'android', '**/node_modules', '.claude', 'coverage']),
  // The dead issue importer, removed by #1563.
  globalIgnores(['scripts/create_github_issues.mjs']),
  {
    files: ['**/*.{ts,tsx}'],
    ignores: ['server/**', 'signaling/**'],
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
      ...sharedRules,
      ...reactRules,
    },
  },
  {
    // Server and tracker code runs in Node: no browser globals, no React rules.
    files: ['server/**/*.ts', 'signaling/**/*.ts'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: {
      globals: globals.node,
    },
    rules: sharedRules,
  },
  {
    // Gate scripts, server tests, the signaling service and the push service worker.
    files: ['**/*.{js,mjs,cjs}'],
    extends: [js.configs.recommended],
    languageOptions: {
      globals: globals.node,
    },
    rules: {
      'no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['**/*.cjs', 'server/test/**/*.js', 'server/test-support/**/*.js'],
    languageOptions: { sourceType: 'commonjs' },
  },
  {
    // Browser scripts that run code in the page (Playwright `evaluate`).
    files: [
      'scripts/{e2e,perf}/**/*.mjs',
      'scripts/*.cjs',
      'scripts/align-eval.mjs',
      'tools/spikes/**/*.mjs',
    ],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    files: ['public/sw-push.js'],
    languageOptions: { globals: globals.serviceworker, sourceType: 'script' },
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
