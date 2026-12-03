// Builds dist/ from src/: copies every file, and fills the shared header and footer from
// src/_partials/ into each page. dist/ is what Cloudflare serves; there is no Worker script.
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const src = 'src';
const out = 'dist';
// The year is the build year, so a deploy in a new year updates it with no edit.
const values = { year: String(new Date().getFullYear()) };

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await cp(src, out, { recursive: true, filter: (file) => !file.includes('_partials') });

const partial = async (name) => {
  const html = await readFile(path.join(src, '_partials', `${name}.html`), 'utf8');
  return html.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!(key in values)) throw new Error(`Unknown value {{${key}}} in partial ${name}`);
    return values[key];
  });
};

for (const file of await readdir(out)) {
  if (!file.endsWith('.html')) continue;
  const page = path.join(out, file);
  const html = await readFile(page, 'utf8');
  const parts = new Map();
  for (const [, name] of html.matchAll(/<!--#include (\w+)-->\n/g)) {
    parts.set(name, await partial(name));
  }
  await writeFile(page, html.replace(/<!--#include (\w+)-->\n/g, (_, name) => parts.get(name)));
}
