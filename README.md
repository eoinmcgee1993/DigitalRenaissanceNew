# Digital Renaissance

The website at https://digital-renaissance.tech: plain HTML, no build step.

- `site/` is what gets published: `index.html`, `products.html` (`/products`),
  `blog.html` (`/blog`), plus `notes/` and `money-machine/`.
- `money-machine/` holds the tests and 3D-model build for the Money Machine
  page in `site/money-machine/`: `npm test` from inside that folder.
- `CONTENT_OS.md` and `EDITORIAL_SYSTEM.md` are the content pipeline notes.
- `scripts/build-feed.js` generates `site/feed.xml` and `site/sitemap.xml` from
  `content/notes/`. Never edit those two by hand.
- `supabase/` is legacy: the Daily Forge, whose scheduled jobs were paused on
  24 Dec 2026 because it had never queued a post. The migrations stay as the
  record of what was applied to a database other projects share.

## Deploying

Vercel serves the production site: project `digital-renaissance-v3-preview` in the
`eoins-projects-99ff5888` team, linked to this repository. The verified custom domains
are `digital-renaissance.tech` and `www.digital-renaissance.tech`; the apex redirects
to `www`. `vercel.json`
publishes `site/` with no build step and `cleanUrls` on, so `/products` serves
`products.html`. Every push to `main` deploys to production and every other
branch gets a preview. Netlify is no longer used; `scripts/v3-preflight.js`
fails if a `netlify.toml` comes back.

If the Git integration is unavailable, deploy from a checkout with the Vercel
CLI logged in: `npm run deploy:prebuilt`.

## V3 pipeline (`.github/workflows/v3-pipeline.yml`)

Platform roles, including the newsletter, are in `CONTENT_OS.md`. Do not send
subscriber email or publish externally without explicit approval.

1. **Pre-flight** on every push and pull request: `node scripts/v3-preflight.js`
   checks `vercel.json`, the main pages, every same-site link, and that the
   dispatch files parse.
2. **Outbound dispatch** is manual-only. The workflow can run pre-flight on
   pushes, pull requests and its scheduled health check, but it never sends
   posts or emails from those events. To authorize an outbound run, use
   `workflow_dispatch` on `main` and type `PUBLISH` into the confirmation
   input. The dispatcher takes each post in `content/queue/`, appends the
   CTAs from `content/funnel.json` and records successful sends in
   `content/dispatch-ledger.json`.

| Setting | Where | What |
|---|---|---|
| `BUFFER_API_KEY` | repository secret | Key from publish.buffer.com/settings/api |
| `BUFFER_CHANNEL_IDS` | repository variable | Comma-separated Buffer channel ids |
| `DISPATCH_MODE` | repository variable | `draft` (default: prepare drafts) or `queue` (queue Buffer posts and send the Gumroad email). Live queueing still requires the manual `PUBLISH` confirmation in GitHub Actions. |
| `GUMROAD_ACCESS_TOKEN` | repository secret | Not set yet (as of 1 Dec 2026); the launch gate needs it too. Create one in Gumroad under Settings → Advanced → Applications |
| `GUMROAD_EMAIL_AUDIENCE` | repository variable | `followers` (default), `customers` or `all` |

Until the key and channels are set, dispatch logs a warning and sends nothing.
`node scripts/dispatch-buffer.js --dry-run` prints the composed posts.

### Gumroad

Gumroad is reached through the
[gumroad CLI](https://github.com/antiwork/gumroad-cli), the same tool its MCP
connector serves, pinned in the workflows.

- **Posts:** `scripts/publish-gumroad.js posts` emails each queued post (subject
  from its `title`) to your Gumroad audience, once.
- **Funnel products:** `scripts/publish-gumroad.js products` creates any product
  in `content/products.json` that Gumroad doesn't have yet, as an unpublished
  draft with no file. Upload the file in Gumroad (never into this public
  repository), then set `"publish": true` and merge; the next run publishes it.
- **$47 Blueprint:** run *Publish the Claude Operator Blueprint*
  (`.github/workflows/publish-blueprint.yml`) by hand and type `publish`. It
  runs the four gates with `PRE_PUBLISH=1`, publishes, runs all four gates, and
  unpublishes again if they fail. As of 30 Nov 2026 there is no product at
  `/l/claude-operator-blueprint`: the live course is *The Claude Operator*, $27
  at `/l/claude-operator`. Until a $47 product exists at the slug the gates
  expect, this workflow stops at gate 3 and changes nothing.
