import babel from '@rolldown/plugin-babel';
import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { alias } from './alias.ts';
import { tokensCss } from './tokens-css.ts';

const backend = { target: 'http://localhost:3000', changeOrigin: true };

export default defineConfig({
  // Keeps relative plugin paths right when the build is started from the repository root.
  root: fileURLToPath(new URL('.', import.meta.url)),
  plugins: [
    // Must come before react(): it splits each page into its own file.
    tanstackRouter({
      target: 'react',
      autoCodeSplitting: true,
      // A page's placeholder lives in the page's own file. Left out here, it would pull the whole
      // page into the first load.
      codeSplittingOptions: {
        defaultBehavior: [
          ['component', 'pendingComponent'],
          ['errorComponent'],
          ['notFoundComponent'],
        ],
      },
      quoteStyle: 'single',
      semicolons: true,
    }),
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
    tokensCss(),
  ],
  resolve: { alias },
  build: { target: 'es2024' },
  server: { port: 5174, proxy: { '/api': backend } },
});
