# Digital Renaissance publishing handoff repair

Status: audit and implementation brief. No external publishing is enabled by this change.

## Correct system ownership

- Claude is the separate editorial/publishing operator. Do not treat it as a duplicate GitHub publisher or replace it.
- `DigitalRenaissanceNew` is the canonical website and content repository. Vercel deploys the existing `site/` output from `main`; a push to a feature branch must remain a preview.
- `digital-renaissance-auto-post` is a production engine for short-form video assets. Its successful 25 December 2026 run generated and uploaded an MP4 artifact to GitHub Actions; the inspected workflow did not upload that video to YouTube.
- Beehiiv is the intended subscriber and newsletter home. No Beehiiv connector or verified publication URL/embed details were available in this audit.
- Buffer is present in the existing dispatch workflow for social distribution. Gumroad audience email is also wired into that manual workflow, but this must not be treated as the subscriber newsletter platform.

## Verified current state

- `.github/workflows/v3-pipeline.yml` runs preflight and tests on pushes, pull requests and a six-hour schedule.
- Its outbound dispatch job only runs on `workflow_dispatch` from `main` when the operator enters `PUBLISH`.
- Even then, Buffer queueing requires `DISPATCH_MODE=queue`; default mode is `draft`.
- The same workflow sends queued posts to Gumroad's audience email endpoint. This is not Beehiiv and must not be used as a substitute for Beehiiv newsletter delivery.
- `content/dispatch-ledger.json` is currently empty.
- There are 13 dated Markdown files in `content/queue/` (15–27 December 2026, with gaps), and the queue README describes them as outbound social posts, not full canonical articles.
- `CONTENT_OS.md` still names Substack as the newsletter destination. This conflicts with the current owner instruction that Beehiiv is the single email audience home and must be corrected.
- The legacy Supabase Daily Forge is documented as paused because it had never queued a post.
- An existing open PR #7, `redesign/v3-noir-editorial-2026`, contains the V3 noir website redesign and Claude Code guardrails. It explicitly leaves dispatch workflows and credentials untouched. Do not duplicate its website redesign work.

## Root cause of the "nothing is publishing" experience

The repository's scheduled automation is a preflight/health-check, not an autonomous publisher. The actual outbound Buffer/Gumroad job is explicitly manual and approval-gated. The website only deploys files already present in `site/`; there is no evidence in this workflow that Claude's editorial output is automatically ingested into the canonical site or that Beehiiv receives newsletter drafts or sends.

A successful workflow run therefore proves checks passed, not that an article, newsletter or social post was published.

## Repair requirements

1. Preserve Claude as the editorial/publishing operator. Define a clear, version-controlled handoff contract for Claude output into this repository.
2. Keep one canonical article record per editorial item, with stable slug, title, body, source/fact-check notes, CTA, canonical URL, status and derivative references.
3. Separate content preparation, website build/deploy, newsletter preparation and social dispatch into observable stages.
4. Add a delivery ledger that records destination, remote post/message identifier, status, timestamp, canonical content ID and error. Unknown send outcomes must never be retried blindly.
5. Keep Beehiiv as the only subscriber/newsletter audience source. Do not send newsletter editions through Gumroad or add Kit/MailerLite.
6. Treat Beehiiv API/account access as an unresolved dependency until publication identity, credentials and supported API operations are verified. Never invent signup URLs or publication IDs.
7. Make workflow status truthful: "success" must distinguish validated, prepared, deployed and externally delivered. A health check must never report publication success.
8. Keep external sends, scheduling, live site changes and account mutations disabled until explicit owner approval.
9. Add tests for empty queue, missing credentials, duplicate content IDs, partial delivery failures, unknown outcomes and ledger recovery.
10. Preserve Vercel preview isolation for feature branches. Do not merge to main or alter the production domain in this repair PR.

## Acceptance test

A single approved test article can be traced from Claude handoff through canonical content validation, site preview build, Beehiiv-ready newsletter artifact and platform-native social derivatives. Each stage reports its actual status. No external post, subscriber email, schedule or production deployment occurs during the test.

## Open dependency

The precise Claude handoff mechanism is not verified by this repository audit. Implement the adapter only after inspecting the actual Claude publisher's output format and handoff location. Do not assume it is a webhook, GitHub Action, MCP connector or direct repository writer.
