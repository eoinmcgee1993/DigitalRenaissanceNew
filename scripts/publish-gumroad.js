#!/usr/bin/env node
// Publishes to Gumroad through the gumroad CLI (github.com/antiwork/gumroad-cli),
// the same tool the MCP connector wraps. Two jobs:
//
//   posts     Each post in content/queue/ becomes a Gumroad audience email
//             with the funnel CTAs appended. DISPATCH_MODE=draft (default)
//             leaves it as a draft to send from Gumroad; queue sends it to
//             the audience straight away. Recorded in content/dispatch-ledger.json
//             under "gumroad", so each post is emailed once.
//   products  Makes sure every product in content/products.json exists. A
//             missing one is created as an unpublished draft with no file:
//             this repository is public, so a product's file never goes in it.
//             Upload the file in Gumroad, then set "publish": true in the
//             manifest; that reviewed commit is the only thing that publishes.
//
// The $47 Blueprint is not handled here: it goes live through
// .github/workflows/publish-blueprint.yml, behind the four-gate check.
//
// Env: GUMROAD_ACCESS_TOKEN, GUMROAD_BIN (default "gumroad"),
// GUMROAD_EMAIL_AUDIENCE (default "followers"), DISPATCH_MODE.
// --dry-run prints what would happen and passes --dry-run to every CLI write.
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const queueDir = path.join(root, 'content', 'queue');
const ledgerPath = path.join(root, 'content', 'dispatch-ledger.json');
const funnelPath = path.join(root, 'content', 'funnel.json');
const productsPath = path.join(root, 'content', 'products.json');
const LEDGER_KEY = 'gumroad';

const job = process.argv[2];
const dryRun = process.argv.includes('--dry-run');
const bin = process.env.GUMROAD_BIN || 'gumroad';
const mode = (process.env.DISPATCH_MODE || 'draft').trim();
const audience = (process.env.GUMROAD_EMAIL_AUDIENCE || 'followers').trim();

// Every call is non-interactive JSON. Errors carry the CLI's own message, which
// is about the request, not the token: the CLI never prints it.
function gumroad(args, { write = false } = {}) {
  const full = [...args, '--json', '--no-input', '--quiet'];
  if (write && dryRun) full.push('--dry-run');
  try {
    const out = execFileSync(bin, full, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return out.trim() ? JSON.parse(out) : {};
  } catch (err) {
    const detail = (err.stderr || err.stdout || err.message || '').toString().trim().split('\n').slice(-3).join(' ');
    throw new Error(`gumroad ${args.slice(0, 2).join(' ')} failed: ${detail}`);
  }
}

function escapeHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// Plain text to email HTML: blank lines split paragraphs, single newlines become
// <br>, bare URLs become links. Escaped first, so nothing in a post is markup.
// Sentence punctuation after a URL ("see https://x.com/blog.") stays out of the
// link; otherwise the email links to a page that does not exist.
function toHtml(text) {
  return text
    .trim()
    .split(/\n\s*\n/)
    .map((para) => {
      const html = escapeHtml(para.trim())
        .replace(/https?:\/\/[^\s<]+/g, (match) => {
          let url = match;
          let tail = '';
          // Peel trailing punctuation and escaped quote marks off one at a time.
          // A ")" stays when it closes a "(" inside the URL (Wikipedia-style links).
          for (;;) {
            const m = url.match(/(?:[.,;:!?\]]|&quot;|&gt;|\))$/);
            if (!m) break;
            if (m[0] === ')' && (url.match(/\(/g) || []).length >= (url.match(/\)/g) || []).length) break;
            tail = m[0] + tail;
            url = url.slice(0, -m[0].length);
          }
          return `<a href="${url}">${url}</a>${tail}`;
        })
        .replace(/\n/g, '<br>');
      return `<p>${html}</p>`;
    })
    .join('\n');
}

function parsePost(raw) {
  const meta = {};
  let body = raw;
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (m) {
    for (const line of m[1].split(/\r?\n/)) {
      const kv = line.match(/^([A-Za-z_][\w-]*):\s*(.*)$/);
      if (kv) meta[kv[1]] = kv[2].trim();
    }
    body = m[2];
  }
  return { meta, body: body.trim() };
}

function posts() {
  if (!['draft', 'queue'].includes(mode)) throw new Error(`DISPATCH_MODE must be "draft" or "queue", got "${mode}".`);
  if (!['all', 'customers', 'followers'].includes(audience)) {
    throw new Error(`GUMROAD_EMAIL_AUDIENCE must be all, customers or followers, got "${audience}".`);
  }
  const tiers = JSON.parse(fs.readFileSync(funnelPath, 'utf8')).tiers;
  const ledger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
  // Temp file and rename: a kill mid-write keeps the previous ledger intact.
  const save = () => {
    fs.writeFileSync(`${ledgerPath}.tmp`, `${JSON.stringify(ledger, null, 2)}\n`);
    fs.renameSync(`${ledgerPath}.tmp`, ledgerPath);
  };
  const files = fs.existsSync(queueDir)
    ? fs.readdirSync(queueDir).filter((f) => f.endsWith('.md') && f !== 'README.md').sort()
    : [];

  // Sending is two steps, each recorded before the next: create a draft, then
  // send it. An email that reached the audience is therefore always in the
  // ledger, and a send that failed is retried without creating another draft.
  // Only drafts created to be sent (intent "send") are sent later: a draft made
  // in draft mode is the owner's to send from Gumroad, and sending it here
  // after they had would email the audience twice.
  let failures = 0;
  for (const file of files) {
    const entry = ledger[file] && ledger[file][LEDGER_KEY];
    if (entry && entry.state === 'draft' && !entry.emailId) {
      // A draft made for review is the owner's to send from Gumroad: no warning.
      if (entry.intent !== 'send') continue;
      // Repeated every run, so a draft Gumroad never gave an id for is not forgotten.
      console.log(`::warning::${file}: a Gumroad draft was created without an id on ${entry.at}; send or delete it in Gumroad, then mark it sent in the ledger.`);
      continue;
    }
    if (entry && !(entry.state === 'draft' && entry.intent === 'send' && mode === 'queue')) continue;

    let id = entry && entry.emailId;
    if (entry) {
      // A draft left by an earlier run may have gone out after all: a send that
      // timed out after Gumroad accepted it, or one sent by hand in Gumroad.
      // Ask before sending it again.
      try {
        const state = (gumroad(['emails', 'view', id]).email || {}).state;
        if (state === 'published' || state === 'scheduled') {
          if (dryRun) {
            console.log(`[GUMROAD] ${file}: draft ${id} is already ${state}; would record it as sent.`);
            continue;
          }
          ledger[file][LEDGER_KEY] = { ...entry, state: 'sent', sentAt: new Date().toISOString(), note: `found ${state} in Gumroad` };
          save();
          console.log(`[GUMROAD] ${file}: draft ${id} is already ${state} in Gumroad; recorded, not sent again.`);
          continue;
        }
        if (state !== 'draft') throw new Error(`unexpected state "${state}"`);
      } catch (err) {
        failures++;
        console.error(`[GUMROAD] ${file}: could not confirm draft ${id} is unsent, so it was not sent: ${err.message}`);
        continue;
      }
    }
    if (!entry) {
      const { meta, body } = parsePost(fs.readFileSync(path.join(queueDir, file), 'utf8'));
      // An email needs a subject; a social post does not. A post with no title is
      // social-only, so it is skipped, not failed, and no subject is invented.
      if (!meta.title || !body) {
        console.log(`[GUMROAD] ${file}: no title, so not emailed (social only).`);
        continue;
      }
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gumroad-'));
      try {
        const tmp = path.join(dir, 'email.html');
        fs.writeFileSync(tmp, toHtml(`${body}\n\n${tiers.map((t) => t.text.trim()).join('\n')}`));
        const res = gumroad(['emails', 'create', '--subject', meta.title, '--body', tmp, '--audience', audience], { write: true });
        if (dryRun) {
          console.log(`[GUMROAD] ${file}: would create email "${meta.title}" (${audience})${mode === 'queue' ? ' and send it' : ''}.`);
          continue;
        }
        id = res.email && res.email.id;
        ledger[file] = ledger[file] || {};
        // Recorded even without an id: the CLI exited 0, so a draft exists, and
        // a second create would make a duplicate.
        ledger[file][LEDGER_KEY] = { emailId: id || null, state: 'draft', intent: mode === 'queue' ? 'send' : 'review', audience, at: new Date().toISOString() };
        save();
        if (!id) {
          console.log(`::warning::${file}: Gumroad created the email but returned no id; check its drafts and send it there.`);
          continue;
        }
        console.log(`[GUMROAD] ${file}: email drafted (${id}).`);
      } catch (err) {
        failures++;
        console.error(`[GUMROAD] ${file}: ${err.message}`);
        continue;
      } finally {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }

    if (mode !== 'queue' || !id) continue;
    try {
      gumroad(['emails', 'send', id, '--yes'], { write: true });
      if (dryRun) continue;
      ledger[file][LEDGER_KEY] = { ...ledger[file][LEDGER_KEY], state: 'sent', sentAt: new Date().toISOString() };
      save();
      console.log(`[GUMROAD] ${file}: email sent (${id}).`);
    } catch (err) {
      failures++;
      console.error(`[GUMROAD] ${file}: draft ${id} not sent, retried next run: ${err.message}`);
    }
  }
  if (failures) process.exitCode = 1;
}

function matchesSlug(p, slug) {
  return (
    p.custom_permalink === slug ||
    p.permalink === slug ||
    p.short_url === slug ||
    String(p.short_url || '').endsWith(`/l/${slug}`) ||
    String(p.url || '').endsWith(`/l/${slug}`)
  );
}

function products() {
  const manifest = JSON.parse(fs.readFileSync(productsPath, 'utf8')).products;
  const live = gumroad(['products', 'list', '--all']).products || [];

  let failures = 0;
  for (const item of manifest) {
    try {
      const matches = live.filter((p) => matchesSlug(p, item.permalink) && p.deleted !== true);
      if (matches.length > 1) throw new Error(`${matches.length} products use the permalink; fix that in Gumroad first.`);
      let product = matches[0];

      if (!product) {
        const args = [
          'products', 'create', '--draft',
          '--name', item.name,
          '--price', String(item.price),
          '--custom-permalink', item.permalink,
        ];
        if (item.pay_what_you_want) args.push('--pay-what-you-want');
        if (item.description) args.push('--description', item.description);
        if (item.summary) args.push('--custom-summary', item.summary);
        const res = gumroad(args, { write: true });
        if (dryRun) {
          console.log(`[GUMROAD] ${item.permalink}: would create a draft.`);
          continue;
        }
        product = res.product || res;
        // Never published in the run that created it: it has no file yet, and
        // "publish": true may have been set before the product existed.
        console.log(`[GUMROAD] ${item.permalink}: created as a draft (${product.id}). Upload its file in Gumroad.`);
        continue;
      }

      if (item.publish === true && product.published !== true) {
        gumroad(['products', 'publish', product.id], { write: true });
        console.log(`[GUMROAD] ${item.permalink}: ${dryRun ? 'would publish' : 'published'}.`);
      } else {
        console.log(`[GUMROAD] ${item.permalink}: ${product.published ? 'live' : 'draft'}, nothing to do.`);
      }
    } catch (err) {
      failures++;
      console.error(`[GUMROAD] ${item.permalink}: ${err.message}`);
    }
  }
  if (failures) process.exitCode = 1;
}

if (!['posts', 'products'].includes(job)) {
  console.error('Usage: node scripts/publish-gumroad.js <posts|products> [--dry-run]');
  process.exit(1);
}
if (!dryRun && !(process.env.GUMROAD_ACCESS_TOKEN || '').trim()) {
  // A warning, not a failure, matching the Buffer step: the workflow runs on every push.
  console.log('::warning::GUMROAD_ACCESS_TOKEN is not set; nothing published to Gumroad.');
  process.exit(0);
}
try {
  if (job === 'posts') posts();
  else products();
} catch (err) {
  console.error(`[GUMROAD] ${err.message}`);
  process.exit(1);
}
