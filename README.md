# Digital Renaissance

The website at https://digital-renaissance.tech is a plain HTML, CSS and JavaScript publication and digital workshop. No frontend build step is required.

## Site map

- `site/index.html`: homepage.
- `site/products.html`: The Armoury, served at `/products`.
- `site/blog.html`: Journal, served at `/blog`.
- `site/forge.html`: The Forge, served at `/forge`.
- `site/archive.html`: subject index, served at `/archive`.
- `site/about.html`: about the publication, served at `/about`.
- `site/dispatch.html`: Dispatch landing page, served at `/dispatch`.
- `site/notes/`: individual essays and field notes.
- `site/money-machine/`: standalone Money Machine experiment.
- `site/assets/site.css` and `site/assets/site.js`: shared presentation and interaction layer.

Read `DESIGN.md` for the V3 visual system and `CLAUDE.md` for project-specific coding and release guardrails.

## Deploying

Vercel publishes `site/` using `vercel.json`, with no build step and `cleanUrls` enabled. The V3 review project is `digital-renaissance-v3-preview`, linked to this repository in the `eoins-projects-99ff5888` team. It has no custom domain attached.

The redesign is isolated on `redesign/v3-noir-editorial-2026` and reviewed in pull request #7. Do not merge to `main`, change the production domain, or repoint DNS without explicit owner approval. The existing `digital-renaissance.tech` domain has not been changed by this redesign.

Beehiiv is the selected newsletter platform for Dispatch. The publication URL and embed details are not present in the repository, so Dispatch currently serves as an editorial landing page rather than pretending to collect email signups.

Netlify is not used. `scripts/v3-preflight.js` fails if a `netlify.toml` returns.

If the Git integration is unavailable, deploy from a checkout with the Vercel CLI logged in: `npm run deploy:prebuilt`.

## V3 pipeline (`.github/workflows/v3-pipeline.yml`)

1. **Pre-flight** on every push and pull request: `node scripts/v3-preflight.js`
   checks `vercel.json`, the main pages, every same-site link, and that the
   dispatch files parse.
2. **Buffer dispatch** on `main` (push, every 6 hours, or by hand):
   `scripts/dispatch-buffer.js` takes each post in `content/queue/`, appends the
   CTAs from `content/funnel.json` and sends it to Buffer once per channel,
   recording it in `content/dispatch-ledger.json`.

| Setting | Where | What |
|---|---|---|
| `BUFFER_API_KEY` | repository secret | Key from publish.buffer.com/settings/api |
| `BUFFER_CHANNEL_IDS` | repository variable | Comma-separated Buffer channel ids |
| `DISPATCH_MODE` | repository variable | `draft` (default: Buffer drafts and Gumroad email drafts to approve) or `queue` (Buffer posts at the next queue slot and the Gumroad email is sent at once) |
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
