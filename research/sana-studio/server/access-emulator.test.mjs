import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { initializeApp, deleteApp } from 'firebase/app';
import {
  getAuth,
  connectAuthEmulator,
  signInWithEmailAndPassword,
  signInAnonymously,
} from 'firebase/auth';
import { authenticate, requireLearner } from './access.mjs';

test(
  'real Firebase emulator tokens enforce registered and verified learner access',
  { skip: !process.env.FIREBASE_AUTH_EMULATOR_HOST },
  async (t) => {
    assert.match(process.env.FIREBASE_AUTH_EMULATOR_HOST, /^(127\.0\.0\.1|localhost):\d+$/);
    const projectId = 'demo-sana-access';
    const require = createRequire(new URL('../../../functions/package.json', import.meta.url));
    const adminApp = require('firebase-admin/app');
    const adminAuth = require('firebase-admin/auth').getAuth(
      adminApp.initializeApp({ projectId }, 'access-emulator-fixture'),
    );
    const client = initializeApp({ apiKey: 'emulator-only', projectId }, 'access-emulator-fixture');
    const auth = getAuth(client);
    connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, {
      disableWarnings: true,
    });
    t.after(async () => {
      await deleteApp(client);
      await Promise.all(adminApp.getApps().map((app) => adminApp.deleteApp(app)));
    });
    const email = `${randomUUID()}@example.invalid`;
    const password = randomUUID();
    const account = await adminAuth.createUser({ email, password, emailVerified: false });
    const credential = await signInWithEmailAndPassword(auth, email, password);
    const env = { SANA_FIREBASE_PROJECT: projectId };
    const req = { headers: { authorization: `Bearer ${await credential.user.getIdToken()}` } };
    await authenticate(req, env);
    assert.equal(req.sanaUser.uid, account.uid);
    assert.throws(() => requireLearner(req), /verifyEmail/);
    await adminAuth.updateUser(account.uid, { emailVerified: true });
    req.headers.authorization = `Bearer ${await credential.user.getIdToken(true)}`;
    await authenticate(req, env);
    requireLearner(req);
    const anonymous = await signInAnonymously(auth);
    req.headers.authorization = `Bearer ${await anonymous.user.getIdToken()}`;
    await assert.rejects(authenticate(req, env), /authRequired/);
    req.headers.authorization = 'Bearer invalid';
    await assert.rejects(authenticate(req, env), /authRequired/);
  },
);
