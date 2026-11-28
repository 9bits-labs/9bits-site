# 9bits.dev

The company website of 9bits LLC, live at [9bits.dev](https://9bits.dev). It lists the company's
open-source projects and links to each project's own website and source code.

The site is static HTML and CSS in `public/`, served by Cloudflare Workers static assets. There is
no build step and no Worker script.

The heading font is Bricolage Grotesque under the SIL Open Font License (`public/fonts/OFL.txt`).
The site serves it from `public/fonts/`.

## Commands

```bash
npm install
npx playwright install chromium   # once, for the tests
npm run dev                       # local server at http://localhost:8787
npm run check                     # wrangler dry run, then the Playwright tests
npm run deploy                    # npm run check, then wrangler deploy
```

`npm run check` is the full verification. The link test opens every external link, so it needs
network access.

## Deploy

1. Run `npx wrangler login` once.
2. Run `npm run deploy`. Wrangler attaches `9bits.dev` as a custom domain and issues its
   certificate.

## Editing pages

`index.html` and `404.html` each have their own copy of the header and footer. When you change
one, change both.
