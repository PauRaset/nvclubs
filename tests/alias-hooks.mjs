import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export async function resolve(specifier, context, next) {
  if (specifier.startsWith('@/')) {
    const base = path.join(root, specifier.slice(2));
    const file = [base, `${base}.js`, `${base}.mjs`, path.join(base, 'index.js')].find((p) => existsSync(p) && !p.endsWith(path.sep));
    return next(pathToFileURL(file || base).href, context);
  }
  return next(specifier, context);
}
