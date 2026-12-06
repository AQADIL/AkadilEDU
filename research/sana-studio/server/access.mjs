import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  unlinkSync,
} from 'node:fs';
import path from 'node:path';

const require = createRequire(new URL('../../../functions/package.json', import.meta.url));

export function recordForeground(env) {
  if (!env.SANA_SESSION_DIR) return () => {};
  mkdirSync(env.SANA_SESSION_DIR, { recursive: true });
  writeFileSync(path.join(env.SANA_SESSION_DIR, '.last-request'), String(Date.now()));
  const file = path.join(env.SANA_SESSION_DIR, '.active-request');
  writeFileSync(file, '1');
  return () => {
    if (existsSync(file)) unlinkSync(file);
  };
}

export async function authenticate(req, env) {
  req.sanaUser = null;
  if (!req.headers.authorization) return;
  const match = /^Bearer ([^\s]+)$/.exec(req.headers.authorization);
  if (!match || !env.SANA_FIREBASE_PROJECT) throw new Error('authRequired');
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST && !env.SANA_FIREBASE_PROJECT.startsWith('demo-'))
    throw new Error('authRequired');
  try {
    const { getApps, initializeApp } = require('firebase-admin/app');
    const { getAuth } = require('firebase-admin/auth');
    const name = `sana-${env.SANA_FIREBASE_PROJECT}`;
    const app =
      getApps().find((item) => item.name === name) ||
      initializeApp({ projectId: env.SANA_FIREBASE_PROJECT }, name);
    const user = await getAuth(app).verifyIdToken(match[1]);
    if (user.firebase?.sign_in_provider === 'anonymous') throw new Error('authRequired');
    req.sanaUser = user;
  } catch {
    throw new Error('authRequired');
  }
}

export function requireLearner(req) {
  if (!req.sanaUser?.uid) throw new Error('authRequired');
  if (!req.sanaUser.email_verified) throw new Error('verifyEmail');
}

function guestLedger(req, env) {
  if (!env.SANA_SESSION_DIR || !req.socket?.remoteAddress) throw new Error('unavailable');
  const limit = Number(env.SANA_GUEST_REQUESTS);
  if (!Number.isSafeInteger(limit) || limit < 0 || limit > 10) throw new Error('unavailable');
  const key = createHash('sha256').update(req.socket.remoteAddress).digest('hex');
  const file = path.join(env.SANA_SESSION_DIR, `guest-${key}.json`);
  const state = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { used: 0 };
  return { file, state, limit };
}

export function accessState(req, env) {
  if (req.sanaUser)
    return { authenticated: true, verified: !!req.sanaUser.email_verified, remaining: null };
  const { state, limit } = guestLedger(req, env);
  return { authenticated: false, verified: false, remaining: Math.max(0, limit - state.used) };
}

export function reserveRequest(req, env) {
  if (req.sanaUser) return () => {};
  const { file, state, limit } = guestLedger(req, env);
  if (state.used >= limit) throw new Error('guestLimit');
  const save = () => {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(`${file}.pending`, JSON.stringify(state));
    renameSync(`${file}.pending`, file);
  };
  state.used++;
  save();
  let restored = false;
  return () => {
    if (restored) return;
    restored = true;
    state.used--;
    save();
  };
}
