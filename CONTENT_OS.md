# Digital Renaissance Content OS

## System ownership

- **Claude:** editorial operator. Researches, drafts, fact-checks and commits approved canonical articles directly into this repository.
- **GitHub:** source of truth for article text and version history.
- **Website:** public home and canonical article archive at https://www.digital-renaissance.tech/.
- **Beehiiv:** the intended newsletter and subscriber home. It is not yet connected to this repository through a verified publishing integration. Prepare newsletter-ready copy, but do not claim a draft was created, publish an edition, or email subscribers until access and delivery are verified.
- **Gumroad:** product storefront and digital delivery only. It is not the newsletter provider.
- **Social channels:** derivative distribution only. Prepare platform-native copy separately; do not publish or schedule from the website build workflow.

## Canonical article handoff

Claude writes one approved article per file:

`content/notes/<stable-slug>.md`

Required front matter:

```yaml
---
title: Article title
kicker: Editorial territory · Secondary angle
deck: One or two sentence standfirst.
description: Search and social description.
date: YYYY-MM-DD
hook: The central hook in one sentence.
---
```

The Markdown body is the canonical article. Use plain paragraphs, `## ` subheadings and `**bold**` where useful. Avoid duplicate slugs and repeated arguments. Keep factual claims sourced and distinguish evidence from opinion.

When Claude commits a new or updated Markdown note to `main`, the Editorial Publish workflow:

1. Builds the article page at `/notes/<slug>/`.
2. Adds a missing article card to the Journal without duplicating existing entries.
3. Updates the Blog structured data, RSS feed and sitemap.
4. Runs the existing website preflight and send-once tests.
5. Commits generated website files back to `main`.

Vercel's Git integration deploys the generated site from `main`. Its existing ignore rule skips the source-only commit when no files under `site/` changed, then deploys the generated-output commit. Do not manually deploy the same change a second time.

Do not hand-edit generated article pages, the RSS feed or sitemap. Fix the Markdown source or the builder instead.

## Editorial pipeline

IDEA → RESEARCH → ARTICLE → FACT CHECK → EDITORIAL APPROVAL → COMMIT TO MAIN → WEBSITE BUILD → VERCEL DEPLOY → DERIVATIVES → DISTRIBUTION

## Editorial QA

Reject or rewrite if:
- The hook is generic or the argument has no actual point.
- The article pads its word count or sounds like corporate self-help.
- It repeats a recent article without adding a genuinely new angle.
- Sensitive or material factual claims lack reliable support.
- Provocation exists only for shock value.
- The writing contains em dashes, en dashes or the word "lad".
- Product links, prices, testimonials, results or audience numbers are invented.

## Derivatives

After the canonical article is approved, prepare:
- 3 X posts
- 1 LinkedIn post
- 1 Instagram caption
- 1 quote-card text
- 1 short-form video script
- 1 newsletter subject and preview line
- 1 Beehiiv-ready newsletter edition that links back to the canonical website article

These are prepared assets, not proof of external delivery.

## Distribution controls

The website build workflow only publishes repository content to the website. It does not send subscriber email, publish or schedule social posts, send Gumroad audience email, or spend money.

Buffer and Gumroad dispatch remain separate, manual and approval-gated. Do not treat a successful build or Vercel deployment as proof of newsletter or social delivery.

Do not invent a Beehiiv publication URL, publication ID, signup form, API credential or delivery receipt. Keep Beehiiv as the sole intended subscriber home; do not reintroduce Substack or add another email provider.

## Stack

- Static HTML and assets in `site/`.
- Canonical Markdown in `content/notes/`.
- Builder: `scripts/build_editorial.py`, using `scripts/build_note.py` and `scripts/build-feed.js`.
- Repository: `eoinmcgee1993/DigitalRenaissanceNew`.
- Hosting: Vercel Git integration, production from `main`, previews from non-main branches.
- Storefront: Gumroad.
- Newsletter home: Beehiiv, pending verified integration.
