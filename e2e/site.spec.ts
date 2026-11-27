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

test('home page names its projects and shows an emblem for each', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'We build open-source developer tools.',
  );
  await expect(page.getByRole('heading', { level: 3 })).toHaveText(['Lepticons', 'BitFort']);
  for (const emblem of await page.locator('.project .emblem').all()) {
    await expect(emblem).toBeVisible();
  }
  await expect(page.locator('.project .emblem')).toHaveCount(2);
});

test('each project links to its source code with the GitHub mark', async ({ page }) => {
  await page.goto('/');
  for (const [name, href] of [
    ['Lepticons', 'https://github.com/eugener/lepticons'],
    ['BitFort', 'https://github.com/9bits-labs/bitfort'],
  ]) {
    const link = page.getByRole('link', { name: `${name} source code on GitHub` });
    await expect(link).toHaveAttribute('href', href);
    // A <use> that does not find the #github-mark symbol draws nothing and has a width of 0.
    const width = await link
      .locator('use')
      .evaluate((use: SVGGraphicsElement) => use.getBBox().width);
    expect(width).toBeGreaterThan(0);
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
  for (const [target, slab] of [
    ['.hero .stage', '.hero .slab'],
    ['.project >> nth=0', '.project >> nth=0 >> .slab'],
    ['.project >> nth=1', '.project >> nth=1 >> .slab'],
  ]) {
    const transform = () =>
      page.locator(slab).evaluate((panel) => getComputedStyle(panel).transform);
    const resting = await transform();
    await page.locator(target).hover();
    await expect.poll(transform, target).not.toBe(resting);
  }
});

// Apple reviews the site by hand, so every link on it must work. This test needs network access.
// It opens each link in the browser, because some sites (crates.io) refuse plain HTTP clients.
test('every link on every page works', async ({ page }) => {
  const hrefs = new Set<string>();
  for (const path of ['/', '/no-such-page']) {
    await page.goto(path);
    for (const href of await page.locator('a[href]').evaluateAll((links) =>
      links.map((link) => link.getAttribute('href') as string),
    )) {
      hrefs.add(href);
    }
  }

  for (const href of hrefs) {
    if (href.startsWith('mailto:')) continue;
    const [url, fragment] = href.split('#');
    const response = await page.goto(url);
    expect(response?.status(), href).toBe(200);
    // Internal links must point at the final URL, with no redirect.
    if (url.startsWith('/')) expect(response?.request().redirectedFrom(), href).toBeNull();
    if (fragment) await expect(page.locator(`#${fragment}`), href).toHaveCount(1);
  }
});
