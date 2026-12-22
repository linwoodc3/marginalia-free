import { fileURLToPath } from 'node:url';
import { defineConfig, globalIgnores } from 'eslint/config';
import obsidianmd from 'eslint-plugin-obsidianmd';

export default defineConfig([
  globalIgnores([
    '**/node_modules', '**/dist', '**/build', '**/test', '**/tests',
    '**/__tests__', '**/mocks', '**/scripts', '**/docs', '**/*.cjs',
    '**/*.mjs', '**/*.test.*', '**/*.spec.*', 'main.js', '**/i18n',
    '**/locales', '**/translations',
  ]),
  ...obsidianmd.configs.recommended,
  {
    languageOptions: {
      parserOptions: {
        project: './tsconfig.json',
        tsconfigRootDir: fileURLToPath(new URL('.', import.meta.url)),
      },
    },
  },
]);
