# Claude Code Instructions: Digital Renaissance

Read `DESIGN.md` before changing UI.

## Project guardrails
- The deployable website lives in `site/`.
- Hosting is Vercel, with `vercel.json` publishing `site/`.
- The site is plain HTML, CSS and JavaScript. Do not migrate frameworks without a clear, approved reason.
- Keep work on a feature branch until reviewed. Never push redesign work directly to `main`.
- Never change the live domain or production deployment without explicit approval.
- Never modify LEXIS, its repositories, infrastructure or credentials.
- Do not add paid dependencies, paid services or recurring costs without explicit approval.
- Never add secrets, tokens or private keys to Git.

## Brand and design
Follow the monochrome noir editorial direction, tokens and interaction standards in `DESIGN.md`.
- Outclass: visual craft and composition.
- Uizze: interface patterns.
- Taste Skill: art direction and visual taste.
- UI Skills: implementation standards.
- Emil Kowalski's skills: interaction and motion quality.

Do not copy a reference site. Build a coherent Digital Renaissance identity.

## Content and commerce
- Preserve existing product names, Gumroad URLs and prices.
- Preserve the existing Formspree audit endpoint unless the owner explicitly changes it.
- Do not invent testimonials, audience numbers, conversion rates or client results.
- Beehiiv is the selected newsletter platform for Dispatch. No publication URL or embed details are currently available. Do not invent a signup endpoint or publish a fake newsletter form; keep Dispatch as an editorial landing page until the real signup destination is supplied.
- Keep editorial writing direct, evidence-aware and independent. Distinguish fact from opinion.

## Quality gates
1. Run `npm run preflight` and `npm test`.
2. Check every internal link and anchor.
3. Test desktop and mobile layouts.
4. Check keyboard navigation and reduced motion.
5. Verify product links and the audit form.
6. Confirm Money Machine and Ops Suite remain untouched.
7. Provide a preview URL and concise change report.

Never merge to `main` or change the custom domain without explicit approval.
