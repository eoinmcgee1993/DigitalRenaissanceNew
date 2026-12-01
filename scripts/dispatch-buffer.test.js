// Tests for dispatch-buffer.js: a post goes to each Buffer channel at most once.
// Each test copies the script into a temporary repo layout and replaces fetch
// with a fake Buffer API (loaded with -r), so nothing touches Buffer.
// Run: npm test
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

// BUFFER_FAKE: "ok" (accepted), "lost" (Buffer may have accepted it, but the
// response never arrives), "refused" (Buffer answers with a MutationError).
const FAKE_FETCH = `
const fs = require('fs');
global.fetch = async (url, opts) => {
  const input = JSON.parse(opts.body).variables.input;
  fs.appendFileSync(process.env.FAKE_LOG, 'createPost ' + input.channelId + '\\n');
  const mode = process.env.BUFFER_FAKE || 'ok';
  if (mode === 'lost') throw new TypeError('fetch failed: socket hang up');
  const createPost = mode === 'refused'
    ? { __typename: 'MutationError', message: 'Text too long' }
    : { __typename: 'PostActionSuccess', post: { id: 'P1' } };
  return { status: 200, ok: true, headers: { get: () => null }, json: async () => ({ data: { createPost } }) };
};
`;

const dirs = [];
test.after(() => dirs.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'db-test-'));
  dirs.push(dir);
  fs.mkdirSync(path.join(dir, 'scripts'));
  fs.mkdirSync(path.join(dir, 'content', 'queue'), { recursive: true });
  fs.copyFileSync(path.join(__dirname, 'dispatch-buffer.js'), path.join(dir, 'scripts', 'dispatch-buffer.js'));
  fs.writeFileSync(path.join(dir, 'content', 'funnel.json'), JSON.stringify({ tiers: [{ id: 'a', text: 'Free: https://example.com' }] }));
  fs.writeFileSync(path.join(dir, 'content', 'dispatch-ledger.json'), '{}');
  fs.writeFileSync(path.join(dir, 'content', 'queue', '001.md'), 'A post.\n');
  const fake = path.join(dir, 'fake-fetch.js');
  fs.writeFileSync(fake, FAKE_FETCH);
  const log = path.join(dir, 'calls.log');
  fs.writeFileSync(log, '');
  const run = (env = {}) => {
    try {
      execFileSync(process.execPath, ['-r', fake, path.join(dir, 'scripts', 'dispatch-buffer.js')], {
        env: { PATH: process.env.PATH, FAKE_LOG: log, BUFFER_API_KEY: 'k', BUFFER_CHANNEL_IDS: 'c1', ...env },
        stdio: 'pipe',
      });
      return 0;
    } catch (err) {
      return err.status;
    }
  };
  const calls = () => fs.readFileSync(log, 'utf8').split('\n').filter(Boolean);
  const ledger = () => JSON.parse(fs.readFileSync(path.join(dir, 'content', 'dispatch-ledger.json'), 'utf8'));
  return { run, calls, ledger };
}

test('a post is sent once per channel and recorded', () => {
  const t = setup();
  assert.equal(t.run(), 0);
  assert.equal(t.ledger()['001.md'].c1.postId, 'P1');
  assert.equal(t.run(), 0);
  assert.deepEqual(t.calls(), ['createPost c1']);
});

test('a send whose response was lost is not sent again on the next run', () => {
  const t = setup();
  assert.equal(t.run({ BUFFER_FAKE: 'lost' }), 1);
  assert.equal(t.run(), 1, 'the unresolved send keeps the run red until someone checks Buffer');
  assert.deepEqual(t.calls(), ['createPost c1']);
});

test('a send Buffer clearly refused is retried on the next run', () => {
  const t = setup();
  assert.equal(t.run({ BUFFER_FAKE: 'refused' }), 1);
  assert.equal(t.run(), 0);
  assert.deepEqual(t.calls(), ['createPost c1', 'createPost c1']);
  assert.equal(t.ledger()['001.md'].c1.postId, 'P1');
});
