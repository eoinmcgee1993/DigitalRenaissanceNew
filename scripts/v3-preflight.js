#!/usr/bin/env node
// Pre-flight check for the Vercel deploy.
//
// The site is plain HTML with no build step, so there is nothing to compile.
// What can break a deploy here is configuration and links, so that is what this
// checks: vercel.json serves the right folder, the main pages exist, every
// same-site link resolves to a file Vercel will serve, Netlify config has not
// come back, and the dispatch queue and funnel files parse.
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const errors = [];
const fail = (msg) => errors.push(msg);

// 1. vercel.json
let outDir = null;
try {
  const config = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
  outDir = path.join(root, config.outputDirectory || '');
  if (config.outputDirectory !== 'site') fail(`vercel.json outputDirectory is "${config.outputDirectory}", expected "site".`);
  // Netlify served /products from products.html on its own; Vercel only does so with cleanUrls.
  if (config.cleanUrls !== true) fail('vercel.json must set cleanUrls: true, or /products and /blog return 404.');
} catch (err) {
  fail(`vercel.json is missing or invalid: ${err.message}`);
}

// 2. Netlify must not come back: its config would silently take over any site linked to this repo.
for (const leftover of ['netlify.toml', 'netlify', '_redirects', 'site/_redirects']) {
  if (fs.existsSync(path.join(root, leftover))) fail(`Netlify leftover found: ${leftover}`);
}

// 3. Required pages and same-site links.
if (outDir && fs.existsSync(outDir)) {
  for (const page of ['index.html', 'products.html', 'blog.html', '404.html']) {
    if (!fs.existsSync(path.join(outDir, page))) fail(`Missing page: site/${page}`);
  }

  const htmlFiles = [];
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.html')) htmlFiles.push(full);
    }
  })(outDir);

  // How Vercel resolves a path with cleanUrls: the file itself, name.html, or name/index.html.
  const served = (p) => [p, `${p}.html`, path.join(p, 'index.html')].some((c) => fs.existsSync(c) && fs.statSync(c).isFile());

  // The page a same-site href points at, or null for external and data links.
  const resolvePage = (file, ref) => {
    let clean;
    try {
      clean = decodeURIComponent(ref.split(/[?#]/)[0]);
    } catch {
      fail(`${path.relative(root, file)}: link "${ref}" is not a valid URL`);
      return null;
    }
    if (!clean) return file;
    const target = clean.startsWith('/') ? path.join(outDir, clean) : path.join(path.dirname(file), clean);
    return [target, `${target}.html`, path.join(target, 'index.html')].find((c) => fs.existsSync(c) && fs.statSync(c).isFile()) || false;
  };
  const ids = new Map();
  const idsOf = (f) => {
    if (!ids.has(f)) ids.set(f, new Set([...fs.readFileSync(f, 'utf8').matchAll(/\bid="([^"]+)"/g)].map((m) => m[1])));
    return ids.get(f);
  };

  for (const file of htmlFiles) {
    const html = fs.readFileSync(file, 'utf8');
    const rel = path.relative(root, file);
    for (const [, ref] of html.matchAll(/\b(?:href|src)="([^"]*)"/g)) {
      if (!ref || ref === '#' || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(ref) || ref.includes('${')) continue;
      const page = resolvePage(file, ref);
      if (page === null) continue;
      if (page === false) {
        fail(`${rel}: link "${ref}" does not resolve to a file in site/`);
        continue;
      }
      // A missing anchor fails silently in the browser: the click just goes nowhere.
      const hash = ref.includes('#') ? ref.split('#')[1] : '';
      if (hash && page.endsWith('.html') && !idsOf(page).has(hash)) fail(`${rel}: link "${ref}" points at #${hash}, which is not on that page`);
    }
    // One stray apostrophe once stopped the home page script, which left most of
    // the page invisible. Every inline script must at least parse.
    for (const [, code] of html.matchAll(/<script(?![^>]*\bsrc=)(?![^>]*\btype="(?!text\/javascript")[^"]*")[^>]*>([\s\S]*?)<\/script>/g)) {
      try {
        new Function(code);
      } catch (err) {
        fail(`${rel}: an inline script does not parse (${err.message})`);
      }
    }
    const og = html.match(/property="og:image"\s+content="https?:\/\/[^/]+(\/[^"]*)"/);
    if (og && resolvePage(file, og[1]) === false) fail(`${rel}: og:image ${og[1]} is not in site/`);
  }
} else {
  fail('Output directory site/ does not exist.');
}

// 4. Dispatch inputs must parse, so a bad edit fails the PR rather than the post run.
const funnelPath = path.join(root, 'content', 'funnel.json');
try {
  const funnel = JSON.parse(fs.readFileSync(funnelPath, 'utf8'));
  if (!Array.isArray(funnel.tiers) || funnel.tiers.length === 0) fail('content/funnel.json needs a non-empty "tiers" array.');
  for (const t of funnel.tiers || []) {
    if (!t.id || typeof t.text !== 'string' || !t.text.trim()) fail(`content/funnel.json: every tier needs an id and text (${JSON.stringify(t)}).`);
  }
} catch (err) {
  fail(`content/funnel.json is missing or invalid: ${err.message}`);
}
const productsPath = path.join(root, 'content', 'products.json');
try {
  const { products } = JSON.parse(fs.readFileSync(productsPath, 'utf8'));
  if (!Array.isArray(products)) fail('content/products.json needs a "products" array.');
  for (const p of products || []) {
    if (!/^[a-z0-9-]+$/.test(p.permalink || '') || !p.name || !(Number(p.price) >= 0)) {
      fail(`content/products.json: every product needs a lowercase permalink, a name and a price (${JSON.stringify(p)}).`);
    }
  }
} catch (err) {
  fail(`content/products.json is missing or invalid: ${err.message}`);
}
const queueDir = path.join(root, 'content', 'queue');
if (fs.existsSync(queueDir)) {
  for (const f of fs.readdirSync(queueDir).filter((n) => n.endsWith('.md') && n !== 'README.md')) {
    const body = fs.readFileSync(path.join(queueDir, f), 'utf8').replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, '').trim();
    if (!body) fail(`content/queue/${f}: the post has no body`);
  }
}
const ledgerPath = path.join(root, 'content', 'dispatch-ledger.json');
try {
  JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
} catch (err) {
  fail(`content/dispatch-ledger.json is missing or invalid: ${err.message}`);
}

// 5. The feed and sitemap are generated; a hand edit or a missed rebuild leaves them wrong.
try {
  for (const f of require('./build-feed').stale()) fail(`${f} is out of date. Run: node scripts/build-feed.js`);
} catch (err) {
  fail(`feed and sitemap: ${err.message}`);
}

if (errors.length) {
  console.error('[V3 PRE-FLIGHT] FAILED');
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log('[V3 PRE-FLIGHT] Passed: vercel.json, pages, same-site links, no Netlify config, dispatch inputs.');
