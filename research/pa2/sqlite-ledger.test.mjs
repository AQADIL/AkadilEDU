import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { SqliteLedger } from './sqlite-ledger.mjs';
import { createFixtureService } from './http-demo.mjs';
import { catalog, links, web, telegram } from './fixture.mjs';

test('file ledger survives reopening and rejects conflicting writes from another connection', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pa2-ledger-'));
  const path = join(dir, 'events.sqlite');
  let first, second;
  try {
    first = new SqliteLedger(path, links, catalog.questions);
    second = new SqliteLedger(path, links, catalog.questions);
    const event = {eventId:'persist-1', questionId:'f1', correct:0};
    assert.deepEqual(first.accept(web, event), {duplicate:false});
    assert.deepEqual(second.accept(web, event), {duplicate:true});
    assert.throws(() => second.accept(web, {...event, correct:1}), /event_conflict/);
    first.close(); first = null;
    second.close(); second = new SqliteLedger(path, links, catalog.questions);
    assert.equal(second.attempts('learner-a').length, 1);
    assert.equal(second.attempts('learner-b').length, 0);
    assert.deepEqual(second.accept(telegram, {eventId:'persist-2', questionId:'g1', correct:1}), {duplicate:false});
    assert.equal(second.attempts('learner-a').length, 2);
  } finally {
    first?.close(); second?.close(); rmSync(dir, {recursive:true, force:true});
  }
});

test('HTTP plan reads file-backed attempts after service restart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pa2-http-'));
  const path = join(dir, 'events.sqlite');
  let ledger, server;
  const start = async () => {
    ledger = new SqliteLedger(path, links, catalog.questions);
    server = createFixtureService({ledger});
    server.listen(0, '127.0.0.1'); await once(server, 'listening');
    return `http://127.0.0.1:${server.address().port}`;
  };
  const stop = async () => {
    await new Promise((resolve,reject) => server.close(e => e ? reject(e) : resolve()));
    server = null; ledger.close(); ledger = null;
  };
  try {
    let base = await start();
    const response = await fetch(base + '/learning/events', {method:'POST',
      headers:{authorization:'Bearer fixture-web-alice','content-type':'application/json'},
      body:JSON.stringify({eventId:'restart-1',questionId:'f1',answer:'3'})});
    assert.equal(response.status, 200); await response.json();
    await stop(); base = await start();
    const plan = await fetch(base + '/learning/plan', {headers:{authorization:'Bearer fixture-telegram-alice'}});
    assert.equal(plan.status, 200); assert.equal((await plan.json()).observedAnswers, 1);
  } finally {
    if (server) await stop(); else ledger?.close();
    rmSync(dir, {recursive:true, force:true});
  }
});
