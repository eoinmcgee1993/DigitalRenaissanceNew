# Digital Renaissance Content OS

## Platform roles

- **Website:** canonical DR headquarters, permanent article archive, owned URLs, SEO metadata, RSS feed and product pathways.
- **Substack:** chosen publication and reader-discovery channel. Prepare native editions and newsletter drafts here, then link readers back to the corresponding canonical DR article. The account connection and publication URL are not yet verified.
- **Gumroad:** commerce and digital product delivery. The connected DR storefront is verified. Link to relevant existing products rather than sending every reader to the general store.
- **Medium and social channels:** optional distribution surfaces. Adapt each piece to the platform; do not dump identical copy everywhere.

The website remains the source of truth for article URLs. Substack is the reader and newsletter channel, not a second version-controlled archive. Do not invent a Substack URL, publication ID, signup link or claim a publisher connection until verified.

## Pipeline

IDEA → RESEARCH → ARTICLE → QA → APPROVAL → WEBSITE ARCHIVE → SUBSTACK EDITION → DERIVATIVES → DISTRIBUTION → ANALYTICS

## Daily job

1. Select the next editorial territory using rotation plus recent-topic avoidance.
2. Generate a 500–800 word article unless the idea works better as a short hit.
3. Apply the Digital Renaissance voice rules.
4. Flag claims needing evidence.
5. Reject generic self-help, padded arguments and repeated angles.
6. Store the canonical article and metadata in the repository.
7. Build the website page, metadata, related links and RSS item.
8. Prepare a Substack-native edition with a clear link to the canonical website article.
9. Generate derivatives only after the main article survives editorial QA.
10. Queue external distribution for human approval.

## Derivatives

For each approved article, prepare:
- 3 X posts
- 1 LinkedIn post
- 1 Instagram caption
- 1 quote-card text
- 1 short-form video script
- 1 Substack Notes teaser
- 1 newsletter subject and preview line

## Editorial QA

Reject or rewrite if:
- The hook is generic.
- The article sounds like corporate self-help.
- It pads the word count.
- The argument has no actual point.
- It repeats a recent article without adding a new angle.
- Sensitive factual claims are presented without support.
- Provocation exists only for shock value.
- It contains em dashes, en dashes or the word "lad".

## Distribution and approval

Prepare platform-native copy and preserve the canonical website URL. Link relevant Gumroad products only where they genuinely fit the article. The public RSS feed is `https://www.digital-renaissance.tech/feed.xml`.

Substack access is not available through the current connected apps. Draft and queue Substack editions, but do not claim they are published, email subscribers or automate publishing until a supported account connection is verified.

External publishing, subscriber emails, scheduled social posts and paid promotion remain approval-gated. A repository push is not permission to publish externally. The GitHub workflow's manual `PUBLISH` confirmation remains required for Buffer and Gumroad audience dispatch.

## Stack

- Static HTML and assets in `site/`.
- GitHub repository: `eoinmcgee1993/DigitalRenaissanceNew`.
- Vercel Git integration deploys `main` to production and non-main branches to previews.
- Gumroad is the connected product storefront.
- Substack is the selected publication channel, pending account and URL verification.
- GitHub is the canonical versioned content archive.
