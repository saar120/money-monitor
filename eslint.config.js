import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import eslintConfigPrettier from 'eslint-config-prettier';

export default tseslint.config(
  // Global ignores
  {
    ignores: [
      '.*/**',
      'dist/**',
      'node_modules/**',
      'electron/**/*.js',
      'electron/**/*.mjs',
      'electron/**/*.cjs',
      'data/**',
      'backups/**',
      '*.cjs',
      'scripts/**',
    ],
  },

  // desktop-ui has its own config, with type information; ESLint uses the nearest one.
  { languageOptions: { parserOptions: { tsconfigRootDir: import.meta.dirname } } },

  // Backend TypeScript files
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts', 'e2e/**/*.ts'],
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', ignoreRestSiblings: true },
      ],
      '@typescript-eslint/no-explicit-any': 'warn',
      'no-console': 'off',
    },
  },

  // Prettier must be last to override formatting rules
  eslintConfigPrettier,
);
