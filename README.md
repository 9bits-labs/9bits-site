# 9bits.dev

The website of 9bits LLC. It is static HTML and CSS in `public/`, served by Cloudflare Workers
static assets. There is no build step and no Worker script.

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

## First deploy

1. Run `npx wrangler login`.
2. Run `npm run deploy`. Wrangler attaches `9bits.dev` as a custom domain and issues its
   certificate.
3. In the Cloudflare dashboard, turn on Email Routing for `9bits.dev` and forward
   `admin@9bits.dev` to your inbox.
4. Optional: to send `www.9bits.dev` to the apex, add a proxied DNS record for `www` and a
   Redirect Rule to `https://9bits.dev`.

## Editing pages

`index.html` and `404.html` each have their own copy of the header and footer. When you change
one, change both.
