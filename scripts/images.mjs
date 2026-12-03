// Renders the site's raster images into src/ from mark.svg and the site's own CSS, so they always
// match the vector mark and the hero. Run `npm run images` after a change to either.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const scripts = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(scripts, '..', 'src');
const origin = 'http://site.test';

const browser = await chromium.launch();

// Renders `html` at the given size and returns PNG bytes. Paths such as /mark.svg and
// /styles.css resolve to files in src/.
async function render(html, width, height, { transparent = false } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
  await page.route(`${origin}/**`, (route) => {
    const { pathname } = new URL(route.request().url());
    return pathname === '/'
      ? route.fulfill({ contentType: 'text/html', body: html })
      : route.fulfill({ path: path.join(src, pathname) });
  });
  await page.goto(`${origin}/`);
  await page.evaluate(() => document.fonts.ready);
  const png = await page.screenshot({ omitBackground: transparent });
  await page.close();
  return png;
}

// An .ico file that holds one PNG image. All current browsers read PNG data in .ico files.
function ico(png, size) {
  const header = Buffer.alloc(22);
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(1, 4); // one image
  header.writeUInt8(size, 6);
  header.writeUInt8(size, 7);
  header.writeUInt16LE(1, 10); // colour planes
  header.writeUInt16LE(32, 12); // bits per pixel
  header.writeUInt32LE(png.length, 14);
  header.writeUInt32LE(header.length, 18); // the image starts right after this header
  return Buffer.concat([header, png]);
}

const mark = (style) =>
  `<!doctype html><body style="margin:0;${style}"><img src="/mark.svg" alt="" style="display:block;width:100%;height:100%"></body>`;

// Browsers ask for /favicon.ico on their own, and some use it in place of the SVG.
await writeFile(path.join(src, 'favicon.ico'), ico(await render(mark(''), 32, 32, { transparent: true }), 32));

// iOS shows this on the home screen and rounds the corners itself, so it has a solid background.
await writeFile(
  path.join(src, 'apple-touch-icon.png'),
  await render(mark('box-sizing:border-box;height:180px;padding:34px;background:#101318'), 180, 180),
);

// Link previews in chat apps and social sites show this; 1200x630 is the size they expect.
await writeFile(
  path.join(src, 'og.png'),
  await render(await readFile(path.join(scripts, 'og.html'), 'utf8'), 1200, 630),
);

await browser.close();
