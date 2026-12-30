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
npm run test:blocklist            # the blocklist script's tests
node scripts/blocklist.mjs --dry-run  # fetch and check the Spamhaus feeds, change nothing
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

## Blocklist

A WAF custom rule on the 9bits.dev zone blocks the networks that criminals control: the Spamhaus
DROP lists ("Don't Route Or Peer"), (c) The Spamhaus Project, free to use with credit
([terms](https://www.spamhaus.org/drop/terms/)). `scripts/blocklist.mjs` keeps the account IP list
`spamhaus_drop` equal to both DROP feeds, and `.github/workflows/blocklist.yml` runs it once a day.
Each list item names its SBL record. The Cloudflare call replaces every item in the list, so the
script stops before it unless both feeds parse completely and hold a normal number of networks; a
failed run leaves the list as it was.

Set it up once:

1. In the Cloudflare dashboard, create an account IP list named `spamhaus_drop`, with the
   description "Spamhaus DROP, (c) The Spamhaus Project".
2. Create an API token with only the permission Account Filter Lists: Edit, for this account, with
   an expiry date.
3. In this repository, set the secret `CLOUDFLARE_LIST_TOKEN` to the token and the variable
   `CLOUDFLARE_ACCOUNT_ID` to the account ID.
4. Run the workflow once by hand: `gh workflow run blocklist.yml`.
5. On the 9bits.dev zone, add a WAF custom rule with the expression `ip.src in $spamhaus_drop` and
   the action Block.

GitHub turns off a scheduled workflow in a public repository after 60 days with no activity in
the repository.

## Editing pages

The header and footer live once, in `src/_partials/`; each page includes them with
`<!--#include header-->` and `<!--#include footer-->`. The footer's year is the year of the build.
