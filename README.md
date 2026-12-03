# 9bits.dev

The company website of 9bits LLC, live at [9bits.dev](https://9bits.dev). It lists the company's
open-source projects and links to each project's own website and source code.

The site is static HTML and CSS in `src/`, built into `dist/` by `build.mjs`, served by Cloudflare Workers static assets. There is
no build step and no Worker script.

The heading font is Bricolage Grotesque under the SIL Open Font License (`src/fonts/OFL.txt`).
The site serves it from `src/fonts/`.

## Commands

```bash
npm install
npx playwright install chromium   # once, for the tests
npm run dev                       # build, then a local server at http://localhost:8787
npm run check                     # build, wrangler dry run, then the Playwright tests
npm run test:links                # open every link on the site (needs network access)
npm run deploy                    # npm run check, then wrangler deploy
```

`npm run check` is the verification a deploy needs. It does not open outside links, so an outage at
another site cannot block a deploy. Run `npm run test:links` before a deploy that changes links.

## Deploy

1. Run `npx wrangler login` once.
2. Run `npm run deploy`. Wrangler attaches `9bits.dev` as a custom domain and issues its
   certificate.

## Editing pages

The header and footer live once, in `src/_partials/`; each page includes them with
`<!--#include header-->` and `<!--#include footer-->`. The footer's year is the year of the build.
