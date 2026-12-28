# Claude Code Instructions: Digital Renaissance

Read `CONTENT_OS.md` before creating or publishing editorial work. Read `DESIGN.md` if changing the website interface.

## Editorial publishing contract

- Claude is the editorial operator. This repository is the canonical source of truth.
- Create one canonical Markdown article per stable slug at `content/notes/<slug>.md`.
- Include all required front matter fields: `title`, `kicker`, `deck`, `description`, `date` (YYYY-MM-DD) and `hook`.
- Search existing files in `content/notes/` and the Journal before drafting. Do not create duplicate slugs, repeat an existing article, or publish a lightly renamed version of an old argument.
- Keep the Markdown article as the source. Do not hand-edit generated files under `site/notes/`, `site/feed.xml` or `site/sitemap.xml`.
- An approved commit to `main` is the instruction to publish that article to the website. The `editorial-publish.yml` workflow builds the article page, adds it to the Journal, updates Blog structured data, RSS and sitemap, runs checks, and commits the generated site output.
- Do not claim an article is live until the workflow and Vercel production deployment have both completed successfully.
- Do not bypass failed checks or silently report success when the build or deployment fails.

## Article quality

- Write in direct, intelligent, plain English. Keep the Digital Renaissance voice independent, evidence-aware and useful.
- Use the established noir editorial identity. Do not redesign the website as part of an article publication.
- Support material factual claims with sources and separate fact from interpretation.
- Avoid em dashes, en dashes, generic self-help language, padded paragraphs and invented testimonials, statistics, results or product claims.
- Link to existing Gumroad products only where genuinely relevant. Preserve their exact names, prices and URLs.

## Platform boundaries

- Beehiiv is the intended newsletter and subscriber home. Prepare newsletter-ready copy, but do not claim to create a Beehiiv draft, publish an edition or email subscribers until a verified connection and delivery receipt exist.
- Gumroad is the product storefront, not the newsletter platform.
- Do not send Gumroad audience emails as a substitute for Beehiiv.
- Do not publish or schedule social posts from the website build workflow.
- Do not add Substack, another email provider, paid services or recurring costs without explicit approval.
- Never expose secrets, tokens or private keys in commits, logs or generated content.

## Website guardrails

- The deployable website lives in `site/` and is served by Vercel.
- The existing `main` branch is the production source. Non-main branches are previews.
- Preserve the current homepage structure and hero photograph unless a separate redesign is explicitly requested.
- Keep the existing monochrome noir stylesheet and visual direction. Do not overwrite newer articles or site assets with stale branch content.
- Preserve Gumroad product destinations, the existing Formspree audit endpoint, Money Machine and other active site functionality.
- Do not modify LEXIS or any unrelated repository, service or credential.
- Do not add paid dependencies or infrastructure.

## Validation

For editorial changes:
1. Confirm the Markdown front matter is complete and the slug is unique.
2. Run `python scripts/build_editorial.py <slug>`.
3. Run `npm run preflight` and `npm test`.
4. Check the generated canonical URL, Journal entry, RSS item and sitemap entry.
5. Check the GitHub Actions run and the resulting Vercel production deployment.

For design changes, use a separate branch and preview. Do not combine a redesign with an editorial publication commit.
