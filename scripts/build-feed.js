#!/usr/bin/env node
// Generates site/feed.xml and site/sitemap.xml from the notes in content/notes/,
// so every item carries a date and nothing is added by hand.
//
//   node scripts/build-feed.js           write both files
//   node scripts/build-feed.js --check   exit 1 if either file is out of date
//
// scripts/build_note.py runs it after each note; the pre-flight runs the check.
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const SITE = 'https://www.digital-renaissance.tech';
const PAGES = ['/', '/products', '/business-automation', '/blog', '/money-machine/', '/tools/one-task-system-builder/'];

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function notes() {
  const dir = path.join(root, 'content', 'notes');
  const blog = fs.readFileSync(path.join(root, 'site', 'blog.html'), 'utf8');
  return fs.readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => {
    const slug = f.slice(0, -3);
    const front = fs.readFileSync(path.join(dir, f), 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---/);
    const meta = Object.fromEntries((front ? front[1] : '').split(/\r?\n/).filter((l) => l.includes(':'))
      .map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]));
    for (const key of ['title', 'description']) if (!meta[key]) throw new Error(`content/notes/${f}: front matter needs "${key}"`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(meta.date || '')) throw new Error(`content/notes/${f}: date must be YYYY-MM-DD`);
    return { ...meta, url: `${SITE}/notes/${slug}/`, rank: blog.indexOf(`/notes/${slug}/`) };
    // Newest first. Two notes on one day follow their order on the blog page
    // (-1, not on the page yet, sorts first: it is the one being published).
  }).sort((a, b) => b.date.localeCompare(a.date) || a.rank - b.rank);
}

function build() {
  const list = notes();
  const rfc822 = (d) => new Date(`${d}T06:00:00Z`).toUTCString();
  const feed = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
<title>Digital Renaissance | Field Dispatches</title>
<link>${SITE}/blog</link>
<description>Dark editorial dispatches on technology, ownership, work, psychology and the machinery shaping ordinary life.</description>
<language>en-ie</language>
<lastBuildDate>${rfc822(list[0].date)}</lastBuildDate>
<atom:link href="${SITE}/feed.xml" rel="self" type="application/rss+xml" />
${list.map((n) => `<item><title>${esc(n.title)}</title><link>${n.url}</link><guid isPermaLink="true">${n.url}</guid><pubDate>${rfc822(n.date)}</pubDate><description>${esc(n.description)}</description></item>`).join('\n')}
</channel></rss>
`;
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${PAGES.map((p) => `  <url><loc>${SITE}${p}</loc></url>`).join('\n')}
${list.map((n) => `  <url><loc>${n.url}</loc><lastmod>${n.date}</lastmod></url>`).join('\n')}
</urlset>
`;
  return { 'site/feed.xml': feed, 'site/sitemap.xml': sitemap };
}

// Files whose contents no longer match the notes.
function stale() {
  return Object.entries(build()).filter(([f, text]) => {
    const full = path.join(root, f);
    return !fs.existsSync(full) || fs.readFileSync(full, 'utf8') !== text;
  }).map(([f]) => f);
}

module.exports = { stale };

if (require.main === module) {
  if (process.argv.includes('--check')) {
    const out = stale();
    if (out.length) {
      console.error(`Out of date: ${out.join(', ')}. Run: node scripts/build-feed.js`);
      process.exit(1);
    }
  } else {
    for (const [f, text] of Object.entries(build())) fs.writeFileSync(path.join(root, f), text);
    console.log('wrote site/feed.xml and site/sitemap.xml');
  }
}
