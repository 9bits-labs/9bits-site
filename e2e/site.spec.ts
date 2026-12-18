import { expect, test } from '@playwright/test';

test('home page loads with no errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  const response = await page.goto('/', { waitUntil: 'networkidle' });

  expect(response?.status()).toBe(200);
  expect(errors).toEqual([]);
});

test('home page shows the mark in the top bar', async ({ page }) => {
  await page.goto('/');
  // An invalid mark.svg renders as a broken image with a natural width of 0.
  const width = await page
    .locator('.brand img')
    .evaluate((image: HTMLImageElement) => image.naturalWidth);
  expect(width).toBeGreaterThan(0);
});

test('every page has the shared header and footer, with the current year', async ({ page }) => {
  for (const path of ['/', '/no-such-page']) {
    await page.goto(path);
    await expect(page.locator('header .brand')).toHaveCount(1);
    await expect(page.locator('footer')).toContainText(`\u00a9 ${new Date().getFullYear()} 9bits LLC`);
  }
});

test('home page shows the legal name and a contact email link in the footer', async ({ page }) => {
  await page.goto('/');
  const footer = page.locator('footer');
  await expect(footer).toContainText('9bits LLC');
  await expect(footer.getByRole('link', { name: 'Contact' })).toHaveAttribute(
    'href',
    'mailto:admin@9bits.dev',
  );
});

test('home page fits a phone screen with no horizontal scroll', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
});

test('each project has a name, an emblem and a source link with the GitHub mark', async ({ page }) => {
  await page.goto('/');
  const projects = page.locator('.project');
  const count = await projects.count();
  expect(count).toBeGreaterThan(0);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'We build open-source developer tools.',
  );
  await expect(page.locator('.project .emblem')).toHaveCount(count);
  for (const project of await projects.all()) {
    await expect(project.locator('.emblem')).toBeVisible();
    const name = (await project.getByRole('heading', { level: 3 }).textContent()) ?? '';
    expect(name).not.toBe('');
    const link = project.getByRole('link', { name: `${name} source code on GitHub` });
    await expect(link).toHaveAttribute('href', /^https:\/\/github\.com\/[^/]+\/[^/]+$/);
    // A <use> that does not find the #github-mark symbol draws nothing and has a width of 0.
    const width = await link
      .locator('use')
      .evaluate((use: SVGGraphicsElement) => use.getBBox().width);
    expect(width).toBeGreaterThan(0);
  }
  // The exact projects, repositories and sites, so a link to the wrong place fails.
  await expect(projects.getByRole('heading', { level: 3 })).toHaveText(['Lepticons', 'BitFort']);
  for (const [name, repo, site] of [
    ['Lepticons', 'https://github.com/eugener/lepticons', 'https://lepticons.9bits.dev/'],
    ['BitFort', 'https://github.com/9bits-labs/bitfort', 'https://bitfort.dev/'],
  ]) {
    await expect(page.getByRole('link', { name: `${name} source code on GitHub` })).toHaveAttribute(
      'href',
      repo,
    );
    await expect(page.getByRole('link', { name: new URL(site).host, exact: true })).toHaveAttribute(
      'href',
      site,
    );
  }
});

test('every page links the icons, and the site serves them', async ({ page, request }) => {
  for (const path of ['/', '/no-such-page']) {
    await page.goto(path);
    await expect(page.locator('link[rel="icon"][href="/favicon.ico"]')).toHaveCount(1);
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
      'href',
      '/apple-touch-icon.png',
    );
  }
  // An .ico file starts with 00 00 01 00; byte 6 holds the width of its first image.
  const ico = await (await request.get('/favicon.ico')).body();
  expect([...ico.subarray(0, 4)]).toEqual([0, 0, 1, 0]);
  expect(ico[6]).toBe(32);
  // A PNG stores its width and height at bytes 16 and 20.
  const touch = await request.get('/apple-touch-icon.png');
  expect(touch.headers()['content-type']).toBe('image/png');
  const png = await touch.body();
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([180, 180]);
});

test('home page has a share preview whose image the site serves', async ({ page, request }) => {
  await page.goto('/');
  const meta = (property: string) =>
    page.locator(`meta[property="${property}"]`).getAttribute('content');
  expect(await meta('og:url')).toBe('https://9bits.dev/');
  expect(await meta('og:title')).toBe(await page.title());
  expect(await meta('og:description')).toBe(
    await page.locator('meta[name="description"]').getAttribute('content'),
  );
  // Chat apps fetch the image from the address in the tag, so it must be absolute.
  expect(await meta('og:image')).toBe('https://9bits.dev/og.png');
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
    'content',
    'summary_large_image',
  );
  const png = await (await request.get('/og.png')).body();
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([
    Number(await meta('og:image:width')),
    Number(await meta('og:image:height')),
  ]);
});

test('the font is cached for a year, and the headers file is not served', async ({ request }) => {
  const font = await request.get('/fonts/bricolage-grotesque.woff2');
  expect(font.headers()['cache-control']).toBe('public, max-age=31536000, immutable');
  // Pages must stay revalidated, so a deploy shows at once.
  const home = await request.get('/');
  expect(home.headers()['cache-control']).not.toContain('immutable');
  expect((await request.get('/_headers')).status()).toBe(404);
});

test('every page sends the security headers', async ({ request }) => {
  for (const path of ['/', '/no-such-page']) {
    const headers = (await request.get(path)).headers();
    const csp = headers['content-security-policy'] ?? '';
    expect(csp, path).toContain("default-src 'self'");
    expect(csp, path).toContain("frame-ancestors 'none'");
    expect(csp, path).toContain("object-src 'none'");
    expect(headers['x-frame-options'], path).toBe('DENY');
    expect(headers['x-content-type-options'], path).toBe('nosniff');
    expect(headers['referrer-policy'], path).toBe('strict-origin-when-cross-origin');
  }
});

test('an unknown path returns 404 with the not-found page', async ({ page }) => {
  const response = await page.goto('/no-such-page');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Page not found');
  await expect(page.getByRole('link', { name: 'home page' })).toHaveAttribute('href', '/');
});

test('the dark color scheme changes the page colors', async ({ page }) => {
  const colors = () =>
    page.evaluate(() => {
      const style = getComputedStyle(document.body);
      return [style.backgroundColor, style.color];
    });
  await page.goto('/');
  await page.emulateMedia({ colorScheme: 'light' });
  const light = await colors();
  await page.emulateMedia({ colorScheme: 'dark' });
  const dark = await colors();
  expect(dark[0]).not.toBe(light[0]);
  expect(dark[1]).not.toBe(light[1]);
});

test('the lamps do not move when the visitor asks for reduced motion', async ({ page }) => {
  const motion = () =>
    page.evaluate(() => ({
      animation: getComputedStyle(document.querySelector('.lamps .on') as Element).animationName,
      transition: getComputedStyle(document.querySelector('.lamps') as Element).transitionDuration,
    }));
  await page.goto('/');
  expect(await motion()).toEqual({ animation: 'lamp-on', transition: '0.6s' });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await motion()).toEqual({ animation: 'none', transition: '0s' });
});

test('each slab turns toward the visitor under the pointer', async ({ page }) => {
  await page.goto('/');
  // The hero panel turns under the pointer; each project's panel turns when its card does.
  const projects = await page.locator('.project').count();
  const pairs = [['.hero .stage', '.hero .slab']];
  for (let n = 0; n < projects; n++) {
    pairs.push([`.project >> nth=${n}`, `.project >> nth=${n} >> .slab`]);
  }
  for (const [target, slab] of pairs) {
    const transform = () =>
      page.locator(slab).evaluate((panel) => getComputedStyle(panel).transform);
    const resting = await transform();
    await page.locator(target).hover();
    await expect.poll(transform, target).not.toBe(resting);
  }
});
