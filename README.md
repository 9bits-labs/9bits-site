# 9bits.dev

The company website of 9bits LLC, live at [9bits.dev](https://9bits.dev). It lists the company's
open-source projects and links to each project's own website and source code.

The site is static HTML and CSS in `src/`. `build.mjs` builds it into `dist/`, and Cloudflare
Workers static assets serve `dist/`. There is no Worker script. `wrangler dev` and `wrangler deploy`
run the build first.

The heading font is Bricolage Grotesque under the SIL Open Font License (`src/fonts/OFL.txt`).
Its source is `src/fonts/`, and the site serves it from `dist/fonts/`.

## Commands

```bash
npm install
npx playwright install chromium   # once, for the tests
npm run dev                       # local server at http://localhost:8787, rebuilt on each change
npm run lint                      # Biome
npm run check                     # lint, build tests, wrangler dry run, then the Playwright tests
npm run test:links                # open every link on the site (needs network access)
npm run images                    # render the icons and the share image (og.png) into src/
npm run deploy                    # npm run check, then wrangler deploy
```

`npm run check` is the verification a deploy needs. It does not open outside links, so an outage at
another site cannot block a deploy. Run `npm run test:links` before a deploy that changes links.

GitHub Actions (`.github/workflows/check.yml`) runs `npm run check` on each pull request and each
push to `develop` or `main`, and `npm run test:links` every Monday. Work goes to `develop`, the
default branch, through a pull request with a passing `check` job. A release fast-forwards `main`
to `develop`, so `main` holds only commits that passed `check`; deploy from `main`.

Dependabot (`.github/dependabot.yml`) opens pull requests each Monday for new versions of the npm
tools and of the GitHub Actions. It waits a week after each release.

## Deploy

1. Run `npx wrangler login` once.
2. On `main`, run `npm run deploy`. Wrangler attaches `9bits.dev` as a custom domain and issues its
   certificate.

## Editing pages

The header and footer live once, in `src/_partials/`; each page includes them with
`<!--#include header-->` and `<!--#include footer-->`. The footer's year is the year of the build.
