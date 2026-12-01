// Tests for record-ledger.sh, which commits a dispatch run's ledger entries to
// main. Each test builds a throwaway bare "origin" and a clone standing in for
// the workflow's checkout, so nothing touches GitHub.
// Run: npm test
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const SCRIPT = path.join(__dirname, 'record-ledger.sh');
const LEDGER = 'content/dispatch-ledger.json';
const dirs = [];
test.after(() => dirs.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' });
const writeJson = (file, obj) => fs.writeFileSync(file, `${JSON.stringify(obj, null, 2)}\n`);
const ident = ['-c', 'user.email=t@example.com', '-c', 'user.name=t'];

// origin holds `start`; the returned checkout is the job's clone of it.
function setup(start) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rl-test-'));
  dirs.push(dir);
  const origin = path.join(dir, 'origin.git');
  const seed = path.join(dir, 'seed');
  git(dir, 'init', '-q', '--bare', '-b', 'main', origin);
  git(dir, 'clone', '-q', origin, seed);
  fs.mkdirSync(path.join(seed, 'content'));
  writeJson(path.join(seed, LEDGER), start);
  git(seed, 'add', '-A');
  git(seed, ...ident, 'commit', '-q', '-m', 'init');
  git(seed, 'push', '-q', 'origin', 'main');
  const job = path.join(dir, 'job');
  git(dir, 'clone', '-q', origin, job);
  const out = path.join(dir, 'out');
  fs.mkdirSync(out);
  // Someone else pushing to main while the job runs.
  const pushToMain = (ledger) => {
    if (typeof ledger === 'string') fs.writeFileSync(path.join(seed, LEDGER), ledger);
    else writeJson(path.join(seed, LEDGER), ledger);
    git(seed, 'add', '-A');
    git(seed, ...ident, 'commit', '-q', '-m', 'edit on main');
    git(seed, 'push', '-q', 'origin', 'main');
  };
  const run = () => {
    try {
      execFileSync('bash', ['-e', SCRIPT, out], {
        cwd: job,
        stdio: 'pipe',
        env: { ...process.env, RECORD_RETRY_DELAY: '0', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com' },
      });
      return 0;
    } catch (err) {
      return err.status;
    }
  };
  const mainLedger = () => JSON.parse(git(seed, 'show', 'origin/main:' + LEDGER).toString());
  const fetchMain = () => git(seed, 'fetch', '-q', 'origin');
  // The next push to origin is rejected once, like losing a race to another push.
  const rejectNextPush = () => {
    const hook = path.join(origin, 'hooks', 'pre-receive');
    const flag = path.join(dir, 'rejected-once');
    fs.writeFileSync(hook, `#!/bin/sh\nif [ ! -f '${flag}' ]; then touch '${flag}'; echo 'rejected' >&2; exit 1; fi\nexit 0\n`, { mode: 0o755 });
  };
  return { job, out, run, pushToMain, mainLedger, fetchMain, origin, rejectNextPush };
}

test("records this run's new entries on main", () => {
  const t = setup({});
  writeJson(path.join(t.job, LEDGER), { 'a.md': { c1: { postId: 'P1' } } });
  assert.equal(t.run(), 0);
  t.fetchMain();
  assert.deepEqual(t.mainLedger(), { 'a.md': { c1: { postId: 'P1' } } });
});

test('keeps an edit made on main while the run was going', () => {
  const t = setup({ 'old.md': { gumroad: { state: 'draft' } } });
  // The run adds one entry and carries old.md unchanged from its checkout.
  writeJson(path.join(t.job, LEDGER), { 'old.md': { gumroad: { state: 'draft' } }, 'a.md': { c1: { postId: 'P1' } } });
  t.pushToMain({ 'old.md': { gumroad: { state: 'sent' } } });
  assert.equal(t.run(), 0);
  t.fetchMain();
  assert.deepEqual(t.mainLedger(), { 'old.md': { gumroad: { state: 'sent' } }, 'a.md': { c1: { postId: 'P1' } } });
});

test('leaves the unrecorded ledger behind when main cannot be reached', () => {
  const t = setup({});
  writeJson(path.join(t.job, LEDGER), { 'a.md': { c1: { postId: 'P1' } } });
  fs.rmSync(t.origin, { recursive: true, force: true });
  assert.notEqual(t.run(), 0);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(t.out, 'unrecorded-ledger.json'), 'utf8')), { 'a.md': { c1: { postId: 'P1' } } });
});

test("leaves the unrecorded ledger behind when main's ledger is not valid JSON", () => {
  const t = setup({});
  writeJson(path.join(t.job, LEDGER), { 'a.md': { c1: { postId: 'P1' } } });
  t.pushToMain('{ broken');
  assert.notEqual(t.run(), 0);
  assert.ok(fs.existsSync(path.join(t.out, 'unrecorded-ledger.json')));
});

test('does nothing when the run changed no entries', () => {
  const t = setup({ 'a.md': { c1: { postId: 'P1' } } });
  assert.equal(t.run(), 0);
  assert.ok(!fs.existsSync(path.join(t.out, 'unrecorded-ledger.json')));
});

test('retries after a rejected push and records the entries', () => {
  const t = setup({});
  writeJson(path.join(t.job, LEDGER), { 'a.md': { c1: { postId: 'P1' } } });
  t.rejectNextPush();
  assert.equal(t.run(), 0);
  t.fetchMain();
  assert.deepEqual(t.mainLedger(), { 'a.md': { c1: { postId: 'P1' } } });
  assert.ok(!fs.existsSync(path.join(t.out, 'unrecorded-ledger.json')));
});
