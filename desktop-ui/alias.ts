import { fileURLToPath } from 'node:url';

const folder = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** `@/` is this app; `@shared/` is code the backend and the iPhone app use too. */
export const alias = { '@shared': folder('../src/shared'), '@': folder('./src') };
