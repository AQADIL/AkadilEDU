import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { authenticate, accessState, reserveRequest, requireLearner } from './access.mjs';
import { getSession } from './learning.mjs';

function fixture(t) {
  const directory = mkdtempSync(path.join(tmpdir(), 'sana-access-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return {
    env: { SANA_SESSION_DIR: directory, SANA_GUEST_REQUESTS: '2' },
    req: { headers: {}, socket: { remoteAddress: '127.0.0.1' } },
  };
}

test('two guest requests persist across cookie resets, new instances and forged forwarded headers', (t) => {
  const { env, req } = fixture(t);
  reserveRequest(req, env);
  const next = { ...req, headers: { 'x-forwarded-for': '203.0.113.2' } };
  reserveRequest(next, { ...env });
  assert.equal(accessState(next, env).remaining, 0);
  assert.throws(() => reserveRequest(next, env), /guestLimit/);
});

test('failed generation refunds only once, without increasing the original allowance', (t) => {
  const { env, req } = fixture(t);
  const refund = reserveRequest(req, env);
  assert.equal(accessState(req, env).remaining, 1);
  refund();
  refund();
  assert.equal(accessState(req, env).remaining, 2);
});

test('tests require a verified registered identity and ignore body identity claims', async (t) => {
  const { env, req } = fixture(t);
  req.sanaUser = { uid: 'forged', email_verified: true };
  await authenticate(req, env);
  assert.throws(() => requireLearner(req), /authRequired/);
  req.sanaUser = { uid: 'registered', email_verified: false };
  assert.throws(() => requireLearner(req), /verifyEmail/);
  req.sanaUser.email_verified = true;
  requireLearner(req);
  assert.equal(accessState(req, env).remaining, null);
});

test('invalid bearer tokens do not fall back to guest access', async () => {
  await assert.rejects(
    authenticate(
      { headers: { authorization: 'Bearer invalid' } },
      { SANA_FIREBASE_PROJECT: 'demo-sana' },
    ),
    /authRequired/,
  );
});

test('account learning records are separate even when a browser cookie is reused', (t) => {
  const { env, req } = fixture(t);
  const res = { setHeader: () => {} };
  req.sanaUser = { uid: 'one' };
  const first = getSession(req, res, env);
  first.state.attempts.push({ correct: true });
  first.save();
  req.sanaUser = { uid: 'two' };
  assert.equal(getSession(req, res, env).state.attempts.length, 0);
  req.sanaUser = { uid: 'one' };
  assert.equal(getSession(req, res, env).state.attempts.length, 1);
});
