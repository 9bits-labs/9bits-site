// Builds dist/ from src/: copies every file, and fills the shared header and footer from
// src/_partials/ into each page. dist/ is what Cloudflare serves; there is no Worker script.
// Usage: node build.mjs [src] [out]. Both default to the folders next to this script, so the build
// never touches the folder it was started from.
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const [src = path.join(root, 'src'), out = path.join(root, 'dist')] = process.argv.slice(2);
const partials = path.join(src, '_partials');
// The year is the build year, so a deploy in a new year updates it with no edit.
const values = { year: String(new Date().getFullYear()) };
// An include marker and the line break after it, if there is one (LF or CRLF).
const include = /<!--#include (\w+)-->(?:\r?\n)?/g;

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await cp(src, out, { recursive: true, filter: (file) => file !== partials });

const partial = async (name) => {
  const html = await readFile(path.join(partials, `${name}.html`), 'utf8');
  return html.replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!(key in values)) throw new Error(`Unknown value {{${key}}} in partial ${name}`);
    return values[key];
  });
};

for (const file of await readdir(out, { recursive: true })) {
  if (!file.endsWith('.html')) continue;
  const page = path.join(out, file);
  const html = await readFile(page, 'utf8');
  const parts = new Map();
  for (const [, name] of html.matchAll(include)) {
    parts.set(name, await partial(name));
  }
  const built = html.replace(include, (_, name) => parts.get(name));
  // A marker that the pattern misses (a typo, an extra space) would ship as a comment, and the
  // page would have no header or footer. Stop the build instead.
  if (built.includes('<!--#include')) throw new Error(`Unfilled include in ${file}`);
  await writeFile(page, built);
}
