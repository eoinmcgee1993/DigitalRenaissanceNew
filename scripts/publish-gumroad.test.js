// Tests for the one rule that matters most in publish-gumroad.js: an email
// reaches the audience at most once, and every send that happened is recorded.
// Each test copies the script into a temporary repo layout and runs it against
// a fake gumroad CLI that logs its calls, so nothing touches Gumroad.
// Run: npm test (node --test scripts/publish-gumroad.test.js)
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const FAKE_CLI = `#!/usr/bin/env node
const fs = require('fs');
const [cmd, sub, id] = process.argv.slice(2);
fs.appendFileSync(process.env.FAKE_LOG, [cmd, sub, id && !id.startsWith('-') ? id : ''].join(' ').trim() + '\\n');
const out = (o) => process.stdout.write(JSON.stringify(o));
if (cmd === 'emails' && sub === 'create') out(process.env.NO_ID ? { success: true } : { success: true, email: { id: 'E1' } });
else if (cmd === 'emails' && sub === 'send') {
  if (process.env.FAIL_SEND) { process.stderr.write('Error: network'); process.exit(1); }
  out({ success: true });
} else if (cmd === 'emails' && sub === 'view') out({ success: true, email: { id, state: process.env.VIEW_STATE || 'draft' } });
else out({ success: true });
`;

const dirs = [];
test.after(() => dirs.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

function setup(posts) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-test-'));
  dirs.push(dir);
  fs.mkdirSync(path.join(dir, 'scripts'));
  fs.mkdirSync(path.join(dir, 'content', 'queue'), { recursive: true });
  fs.copyFileSync(path.join(__dirname, 'publish-gumroad.js'), path.join(dir, 'scripts', 'publish-gumroad.js'));
  fs.writeFileSync(path.join(dir, 'content', 'funnel.json'), JSON.stringify({ tiers: [{ id: 'a', text: 'Free: https://example.com/l/free.' }] }));
  fs.writeFileSync(path.join(dir, 'content', 'dispatch-ledger.json'), '{}');
  for (const [name, body] of Object.entries(posts)) fs.writeFileSync(path.join(dir, 'content', 'queue', name), body);
  const cli = path.join(dir, 'fake-gumroad');
  fs.writeFileSync(cli, FAKE_CLI, { mode: 0o755 });
  const log = path.join(dir, 'calls.log');
  fs.writeFileSync(log, '');
  const run = (env = {}, args = []) => {
    try {
      execFileSync(process.execPath, [path.join(dir, 'scripts', 'publish-gumroad.js'), 'posts', ...args], {
        env: { PATH: process.env.PATH, GUMROAD_BIN: cli, FAKE_LOG: log, GUMROAD_ACCESS_TOKEN: 'x', ...env },
        stdio: 'pipe',
      });
      return 0;
    } catch (err) {
      return err.status;
    }
  };
  const output = (env = {}) =>
    execFileSync(process.execPath, [path.join(dir, 'scripts', 'publish-gumroad.js'), 'posts'], {
      env: { PATH: process.env.PATH, GUMROAD_BIN: cli, FAKE_LOG: log, GUMROAD_ACCESS_TOKEN: 'x', ...env },
      encoding: 'utf8',
    });
  const calls = () => fs.readFileSync(log, 'utf8').split('\n').filter(Boolean);
  const ledger = () => JSON.parse(fs.readFileSync(path.join(dir, 'content', 'dispatch-ledger.json'), 'utf8'));
  return { run, output, calls, ledger, dir };
}

const POST = { '001.md': '---\ntitle: Hello\n---\nA post.\n' };

test('queue mode creates a draft, sends it once, and records both steps', () => {
  const t = setup(POST);
  assert.equal(t.run({ DISPATCH_MODE: 'queue' }), 0);
  assert.deepEqual(t.calls(), ['emails create', 'emails send E1']);
  assert.equal(t.ledger()['001.md'].gumroad.state, 'sent');
  assert.equal(t.run({ DISPATCH_MODE: 'queue' }), 0);
  assert.equal(t.calls().length, 2, 'a recorded post is never touched again');
});

test('a failed send is retried without a second draft', () => {
  const t = setup(POST);
  assert.equal(t.run({ DISPATCH_MODE: 'queue', FAIL_SEND: '1' }), 1);
  assert.equal(t.ledger()['001.md'].gumroad.state, 'draft');
  assert.equal(t.run({ DISPATCH_MODE: 'queue' }), 0);
  assert.deepEqual(t.calls(), ['emails create', 'emails send E1', 'emails view E1', 'emails send E1']);
  assert.equal(t.ledger()['001.md'].gumroad.state, 'sent');
});

test('a retried draft that already went out is recorded, not sent again', () => {
  const t = setup(POST);
  t.run({ DISPATCH_MODE: 'queue', FAIL_SEND: '1' });
  assert.equal(t.run({ DISPATCH_MODE: 'queue', VIEW_STATE: 'published' }), 0);
  assert.deepEqual(t.calls(), ['emails create', 'emails send E1', 'emails view E1']);
  assert.equal(t.ledger()['001.md'].gumroad.state, 'sent');
});

test('a draft made in draft mode is never sent later in queue mode', () => {
  const t = setup(POST);
  assert.equal(t.run(), 0);
  assert.equal(t.run({ DISPATCH_MODE: 'queue' }), 0);
  assert.deepEqual(t.calls(), ['emails create']);
});

test('a create with no id is recorded and never repeated', () => {
  const t = setup(POST);
  assert.equal(t.run({ DISPATCH_MODE: 'queue', NO_ID: '1' }), 0);
  assert.equal(t.run({ DISPATCH_MODE: 'queue' }), 0);
  assert.deepEqual(t.calls(), ['emails create']);
});

test('an old-format ledger entry counts as done', () => {
  const t = setup(POST);
  fs.writeFileSync(path.join(t.dir, 'content', 'dispatch-ledger.json'), JSON.stringify({ '001.md': { gumroad: { emailId: 'E0', mode: 'queue' } } }));
  assert.equal(t.run({ DISPATCH_MODE: 'queue' }), 0);
  assert.deepEqual(t.calls(), []);
});

test('a dry run leaves the ledger untouched', () => {
  const t = setup(POST);
  assert.equal(t.run({ DISPATCH_MODE: 'queue' }, ['--dry-run']), 0);
  assert.deepEqual(t.ledger(), {});
});

test('a post without a title is skipped without failing the run', () => {
  const t = setup({ '002.md': 'Social only.\n' });
  assert.equal(t.run({ DISPATCH_MODE: 'queue' }), 0);
  assert.deepEqual(t.calls(), []);
});

test('a dry run that finds a retried draft already sent leaves the ledger untouched', () => {
  const t = setup(POST);
  t.run({ DISPATCH_MODE: 'queue', FAIL_SEND: '1' });
  const before = JSON.stringify(t.ledger());
  assert.equal(t.run({ DISPATCH_MODE: 'queue', VIEW_STATE: 'published' }, ['--dry-run']), 0);
  assert.equal(JSON.stringify(t.ledger()), before);
});

test('a draft-mode draft with no id is left to the owner without a warning every run', () => {
  const t = setup(POST);
  t.run({ NO_ID: '1' });
  assert.doesNotMatch(t.output(), /without an id/);
});

test('a queue-mode draft with no id keeps warning until someone resolves it', () => {
  const t = setup(POST);
  t.run({ DISPATCH_MODE: 'queue', NO_ID: '1' });
  assert.match(t.output({ DISPATCH_MODE: 'queue' }), /without an id/);
});
