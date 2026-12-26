import { fileURLToPath } from 'node:url';
export { createReactApp as createApp } from './react/index.ts';

export const uiDir =
  process.env.E2E_REACT_DIR ?? fileURLToPath(new URL('../../desktop-ui/dist', import.meta.url));
