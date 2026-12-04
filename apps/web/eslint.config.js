import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'
import eslintConfigPrettier from 'eslint-config-prettier'

export default defineConfig([
  globalIgnores(['dist', '.node_modules_root_backup']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
      eslintConfigPrettier,
    ],
    rules: {
      // Upgraded eslint-plugin-react-hooks 7.1+ flags intentional async-loading/wizard resets in effects.
      'react-hooks/set-state-in-effect': 'off',
    },
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
  },
  {
    files: ['src/game/GameCanvas.tsx'],
    rules: {
      // Phaser scene lifecycle functions rely on framework-bound `this`.
      // This syntax is valid for Phaser and not related to React hooks behavior.
      'react-hooks/unsupported-syntax': 'off',
    },
  },
])
