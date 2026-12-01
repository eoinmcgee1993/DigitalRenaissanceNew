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

// BUFFER_FAKE picks what the fake Buffer does with each createPost:
//   ok          accepted, returns a post id
//   lost        the connection drops: Buffer may have created the post
//   refused     a MutationError: Buffer said no, nothing was created
//   http400     a 4xx before anything ran            -> safe to retry
//   http408     request timeout: may have run        -> unknown
//   http429     rate limited                         -> safe to retry, stop the run
//   http500     server error after the request       -> unknown
//   gql-refused GraphQL errors and no data at all    -> refused before running
//   gql-partial GraphQL errors and a null createPost -> unknown
//   id-errors   a post id together with errors       -> created
//   weird       200 with an unexpected body          -> unknown
const FAKE_FETCH = `
const fs = require('fs');
global.fetch = async (url, opts) => {
  const input = JSON.parse(opts.body).variables.input;
  fs.appendFileSync(process.env.FAKE_LOG, 'createPost ' + input.channelId + '\\n');
  const mode = process.env.BUFFER_FAKE || 'ok';
  if (mode === 'lost') throw new TypeError('fetch failed: socket hang up');
  const reply = (status, body) => ({ status, ok: status < 300, headers: { get: () => null }, json: async () => body });
  const ok = { data: { createPost: { __typename: 'PostActionSuccess', post: { id: 'P1' } } } };
  switch (mode) {
    case 'refused': return reply(200, { data: { createPost: { __typename: 'MutationError', message: 'Text too long' } } });
    case 'http400': return reply(400, {});
    case 'http408': return reply(408, {});
    case 'http429': return reply(429, {});
    case 'http500': return reply(500, {});
    case 'gql-refused': return reply(200, { errors: [{ message: 'Unauthorized' }] });
    case 'gql-partial': return reply(200, { data: { createPost: null }, errors: [{ message: 'internal' }] });
    case 'id-errors': return reply(200, { ...ok, errors: [{ message: 'warning' }] });
    case 'weird': return reply(200, { data: {} });
    default: return reply(200, ok);
  }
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
  fs.writeFileSync(path.join(dir, 'content', 'queue', '002.md'), 'Another post.\n');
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
  assert.deepEqual(t.calls(), ['createPost c1', 'createPost c1']);
});

test('a send whose response was lost is not sent again on the next run', () => {
  const t = setup();
  assert.equal(t.run({ BUFFER_FAKE: 'lost' }), 1);
  assert.equal(t.run(), 1, 'the unresolved send keeps the run red until someone checks Buffer');
  assert.equal(t.calls().length, 2, 'two files sent once each, neither again');
});

test('a send Buffer clearly refused is retried on the next run', () => {
  const t = setup();
  assert.equal(t.run({ BUFFER_FAKE: 'refused' }), 1);
  assert.equal(t.run(), 0);
  assert.equal(t.calls().length, 4, 'both files refused, then both sent');
  assert.equal(t.ledger()['001.md'].c1.postId, 'P1');
});

// Each answer Buffer can give is either "nothing was created, try again"
// (retried next run) or "it may exist" (held as pending, never resent blindly).
for (const mode of ['http400', 'gql-refused']) {
  test(`${mode}: nothing was created, so the next run sends it again`, () => {
    const t = setup();
    assert.equal(t.run({ BUFFER_FAKE: mode }), 1);
    assert.equal(t.run(), 0);
    assert.equal(t.calls().length, 4);
  });
}

for (const mode of ['http408', 'http500', 'gql-partial', 'weird']) {
  test(`${mode}: the post may exist, so it is held as pending and not resent`, () => {
    const t = setup();
    assert.equal(t.run({ BUFFER_FAKE: mode }), 1);
    assert.equal(t.ledger()['001.md'].c1.state, 'pending');
    assert.equal(t.run(), 1);
    assert.equal(t.calls().length, 2);
  });
}

test('a post id is recorded even when Buffer also returns errors', () => {
  const t = setup();
  assert.equal(t.run({ BUFFER_FAKE: 'id-errors' }), 0);
  assert.equal(t.ledger()['001.md'].c1.postId, 'P1');
});

test('a rate limit stops the run and leaves later posts unsent, to go next time', () => {
  const t = setup();
  assert.equal(t.run({ BUFFER_FAKE: 'http429' }), 1);
  assert.deepEqual(t.calls(), ['createPost c1']);
  assert.deepEqual(t.ledger(), {});
  assert.equal(t.run(), 0);
  assert.equal(t.calls().length, 3);
});
