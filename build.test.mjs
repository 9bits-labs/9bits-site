import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { access, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const script = fileURLToPath(new URL('./build.mjs', import.meta.url));
const year = new Date().getFullYear();

// Makes a small site in a temporary folder, with the given pages next to a header and a footer.
async function site(pages) {
  const root = await mkdtemp(path.join(tmpdir(), '9bits-build-'));
  const src = path.join(root, 'src');
  await mkdir(path.join(src, '_partials'), { recursive: true });
  await writeFile(path.join(src, '_partials', 'header.html'), '<header>top</header>\n');
  await writeFile(path.join(src, '_partials', 'footer.html'), '<footer>&copy; {{year}}</footer>\n');
  for (const [file, html] of Object.entries(pages)) {
    await mkdir(path.dirname(path.join(src, file)), { recursive: true });
    await writeFile(path.join(src, file), html);
  }
  const out = path.join(root, 'dist');
  return { root, src, out, read: (file) => readFile(path.join(out, file), 'utf8') };
}

const build = ({ src, out }) => run(process.execPath, [script, src, out]);

test('fills includes after LF, after CRLF, and at the end of a file', async () => {
  const dirs = await site({
    'lf.html': '<!--#include header-->\n<main></main>\n',
    'crlf.html': '<!--#include header-->\r\n<main></main>\r\n',
    'eof.html': '<main></main>\n<!--#include footer-->',
  });
  await build(dirs);
  assert.equal(await dirs.read('lf.html'), '<header>top</header>\n<main></main>\n');
  assert.equal(await dirs.read('crlf.html'), '<header>top</header>\n<main></main>\r\n');
  assert.equal(await dirs.read('eof.html'), `<main></main>\n<footer>&copy; ${year}</footer>\n`);
});

test('fills includes in pages in subfolders', async () => {
  const dirs = await site({ 'projects/one.html': '<!--#include header-->\n' });
  await build(dirs);
  assert.equal(await dirs.read('projects/one.html'), '<header>top</header>\n');
});

test('does not copy the partials folder', async () => {
  const dirs = await site({ 'index.html': '<!--#include header-->\n' });
  await build(dirs);
  assert.equal(await dirs.read('index.html'), '<header>top</header>\n');
  await assert.rejects(access(path.join(dirs.out, '_partials')));
});

test('fails when a page has an include that it cannot fill', async () => {
  const dirs = await site({ 'typo.html': '<!--#include header -->\n' });
  await assert.rejects(build(dirs), (error) => {
    assert.match(error.stderr, /Unfilled include in typo\.html/);
    return true;
  });
});

test('leaves the folder it was started from alone', async () => {
  const elsewhere = await mkdtemp(path.join(tmpdir(), '9bits-cwd-'));
  await mkdir(path.join(elsewhere, 'dist'));
  await writeFile(path.join(elsewhere, 'dist', 'keep.txt'), 'keep');
  await run(process.execPath, [script], { cwd: elsewhere });
  assert.equal(await readFile(path.join(elsewhere, 'dist', 'keep.txt'), 'utf8'), 'keep');
});
