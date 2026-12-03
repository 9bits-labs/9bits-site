import { expect, test } from '@playwright/test';

// Apple reviews the site by hand, so every link on it must work. This test needs network access,
// so `npm run deploy` does not run it: an outage at an outside site must not block a deploy.
// Run it with `npm run test:links`.
// It opens each link in the browser, because some sites (crates.io) refuse plain HTTP clients.
test('every link on every page works @links', async ({ page }) => {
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
