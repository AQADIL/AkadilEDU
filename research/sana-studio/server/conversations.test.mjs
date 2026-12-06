import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { beginTurn, manageConversations } from './conversations.mjs';
import { getSession } from './learning.mjs';

function fixture(t) {
  const directory = mkdtempSync(path.join(tmpdir(), 'sana-history-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const req = { headers: {} };
  const res = { setHeader() {} };
  const env = { SANA_SESSION_DIR: directory };
  const body = { chatId: randomUUID(), turnId: randomUUID(), question: 'A real question' };
  return { req, res, env, body, content: [{ type: 'text', text: body.question }] };
}

test('stores photos, answer and interactive metadata across new requests and preserves learning records', (t) => {
  const { req, res, env, body, content } = fixture(t);
  const learning = getSession(req, res, env);
  learning.state.attempts.push({ correct: true });
  learning.save();
  content.push({ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,/9j/' } });
  const turn = beginTurn(req, res, env, body, content);
  const meta = { activity: { title: 'Circle', html: '<p>Circle</p>' } };
  turn.save('Verified answer', meta, 'complete');
  const loaded = manageConversations({ headers: { ...req.headers } }, res, env, { action: 'list' });
  assert.equal(loaded.activeId, body.chatId);
  assert.deepEqual(loaded.chat.turns[0].content, content);
  assert.deepEqual(loaded.chat.turns[0].meta, meta);
  assert.equal(loaded.chat.turns[0].answer, 'Verified answer');
  assert.equal(getSession(req, res, env).state.attempts.length, 1);
});

test('account and guest histories remain isolated, including guessed chat IDs', (t) => {
  const { req, res, env, body, content } = fixture(t);
  req.sanaUser = { uid: 'learner-a' };
  beginTurn(req, res, env, body, content).save('Answer', null, 'complete');
  for (const sanaUser of [{ uid: 'learner-b' }, undefined]) {
    const stranger = { headers: { ...req.headers }, sanaUser };
    assert.deepEqual(manageConversations(stranger, res, env, { action: 'list' }).chats, []);
    assert.throws(
      () => manageConversations(stranger, res, env, { action: 'open', id: body.chatId }),
      /request/,
    );
    assert.throws(
      () => manageConversations(stranger, res, env, { action: 'delete', id: body.chatId }),
      /request/,
    );
  }
});

test('new chat keeps history; rename persists; deleting active chat removes attachments and cannot be resurrected by a late stream', (t) => {
  const { req, res, env, body, content } = fixture(t);
  const turn = beginTurn(req, res, env, body, content);
  manageConversations(req, res, env, { action: 'new' });
  turn.save('Complete', null, 'complete');
  let result = manageConversations(req, res, env, {
    action: 'rename',
    id: body.chatId,
    title: 'New title',
  });
  assert.equal(result.activeId, null);
  assert.equal(result.chats[0].title, 'New title');
  result = manageConversations(req, res, env, { action: 'open', id: body.chatId });
  assert.equal(result.chat.turns[0].answer, 'Complete');
  manageConversations(req, res, env, { action: 'delete', id: body.chatId });
  turn.save('Late answer', null, 'complete');
  assert.deepEqual(manageConversations(req, res, env, { action: 'list' }), {
    activeId: null,
    chats: [],
    chat: null,
  });
});

test('retries replace a turn and malformed IDs or rename values never change stored history', (t) => {
  const { req, res, env, body, content } = fixture(t);
  beginTurn(req, res, env, body, content).save('Partial', null, 'stopped');
  beginTurn(req, res, env, body, content).save('Full', null, 'complete');
  for (const title of ['', 'x'.repeat(101), {}])
    assert.throws(
      () => manageConversations(req, res, env, { action: 'rename', id: body.chatId, title }),
      /request/,
    );
  assert.throws(
    () => beginTurn(req, res, env, { ...body, chatId: '../../outside' }, content),
    /request/,
  );
  const result = manageConversations(req, res, env, { action: 'list' });
  assert.equal(result.chat.turns.length, 1);
  assert.equal(result.chat.turns[0].answer, 'Full');
});

test('pinning survives reload and keeps a conversation above newer chats', (t) => {
  const { req, res, env, body, content } = fixture(t);
  beginTurn(req, res, env, body, content).save('Answer', null, 'complete');
  const second = { ...body, chatId: randomUUID(), turnId: randomUUID() };
  beginTurn(req, res, env, second, content).save('Second answer', null, 'complete');
  manageConversations(req, res, env, { action: 'pin', id: body.chatId });
  let result = manageConversations(req, res, env, { action: 'list' });
  assert.equal(result.chats[0].id, body.chatId);
  assert.equal(result.chats[0].pinned, true);
  result = manageConversations(req, res, env, { action: 'pin', id: body.chatId });
  assert.equal(result.chats.find((chat) => chat.id === body.chatId).pinned, false);
});
