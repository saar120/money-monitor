import js from '@eslint/js';
import pluginQuery from '@tanstack/eslint-plugin-query';
import pluginRouter from '@tanstack/eslint-plugin-router';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

/** Which folders of `src` each one may import. A feature never imports another feature. */
const mayImport = {
  lib: [],
  platform: ['lib'],
  i18n: ['platform', 'lib'],
  api: ['platform', 'lib'],
  ui: ['i18n', 'platform', 'lib'],
  domain: ['api', 'ui', 'i18n', 'platform', 'lib'],
  features: ['domain', 'api', 'ui', 'i18n', 'platform', 'lib'],
  routes: ['features', 'domain', 'api', 'ui', 'i18n', 'platform', 'lib'],
};

const everywhere = [
  {
    regex: '^(\\.\\./)+(app|routes|features|domain|api|ui|i18n|platform|lib)/',
    message: 'Use @/ to import from another folder of src.',
  },
  {
    regex: '^@shared/api/',
    allowTypeImports: true,
    message: 'Import only types: the schemas run full Zod, which our CSP blocks.',
  },
  { regex: '^zod$', message: 'Use zod/mini: full Zod runs new Function, which our CSP blocks.' },
];

const escapeMessage = 'Do not leave this folder with ../; import allowed folders through @/.';

const boundaries = Object.entries(mayImport).flatMap(([folder, allowed]) => {
  const regex = `^@/(?!(${allowed.join('|') || '-'})/)`;
  const message = `src/${folder} may import only: ${allowed.join(', ') || 'nothing'}, and itself with ./ or ../`;
  const base = folder === 'features' ? 'src/features/*' : `src/${folder}`;
  const rule = (files, extra = []) => ({
    files: [files],
    ignores: ['**/*.test.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        { patterns: [{ regex, message }, ...extra, ...everywhere] },
      ],
      'no-restricted-syntax': [
        'error',
        ...[{ regex, message }, ...extra].map((entry) => ({
          selector: `ImportExpression[source.value=/${entry.regex.replaceAll('/', '\\u002F')}/]`,
          message: entry.message,
        })),
      ],
    },
  });
  return [
    rule(`src/${folder}/**`),
    ...[1, 2, 3].map((depth) =>
      rule(`${base}${'/*'.repeat(depth - 1)}/*.{ts,tsx}`, [
        { regex: `^(\\.\\./){${depth - 1}}\\.\\.(?:/|$)`, message: escapeMessage },
      ]),
    ),
  ];
});

export default defineConfig(
  globalIgnores(['dist', 'public', 'src/routeTree.gen.ts']),
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ['eslint.config.js'] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [
      reactHooks.configs.flat['recommended-latest'],
      reactRefresh.configs.vite,
      pluginQuery.configs['flat/recommended'],
      pluginRouter.configs['flat/recommended'],
    ],
    rules: {
      '@typescript-eslint/no-restricted-imports': ['error', { patterns: everywhere }],
      // Redirects are thrown on purpose.
      '@typescript-eslint/only-throw-error': [
        'error',
        {
          allow: [
            {
              from: 'package',
              package: '@tanstack/router-core',
              name: ['Redirect', 'NotFoundError'],
            },
          ],
        },
      ],
      '@typescript-eslint/no-confusing-void-expression': 'off',
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  // Route files export only `Route`; the router plugin takes care of hot updates.
  { files: ['src/routes/**'], rules: { 'react-refresh/only-export-components': 'off' } },
  ...boundaries,
  { files: ['eslint.config.js'], extends: [tseslint.configs.disableTypeChecked] },
  prettier,
);
