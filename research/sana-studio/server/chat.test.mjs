import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { chatMiddleware, readEvents, systemPrompt, validateMessages } from './chat.mjs';

const user = (text) => ({ role: 'user', content: [{ type: 'text', text }] });
test('accepts a bounded conversation and rejects privileged roles', () => {
  assert.deepEqual(validateMessages([user('Question')]), [user('Question')]);
  for (const role of ['system', 'developer', 'tool'])
    assert.throws(() => validateMessages([{ ...user('Question'), role }]), /request/);
  assert.throws(() => validateMessages([user('First'), user('Second')]), /request/);
});
test('rejects unbounded context and arbitrary media URLs', () => {
  assert.throws(() => validateMessages([user('x'.repeat(14001))]), /context/);
  for (const url of [
    'file:///private',
    'https://example.invalid/image',
    'data:image/svg+xml;base64,PHN2Zz4=',
  ])
    assert.throws(
      () =>
        validateMessages([{ role: 'user', content: [{ type: 'image_url', image_url: { url } }] }]),
      /file/,
    );
  assert.throws(
    () =>
      validateMessages([
        {
          role: 'user',
          content: [{ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,YmFk' } }],
        },
      ]),
    /file/,
  );
});
test('validates languages and states retrieval limitations', () => {
  assert.throws(() => systemPrompt('de'), /request/);
  assert.match(systemPrompt('kk'), /timestamps must come from these sources/);
  assert.match(systemPrompt('ru'), /one question at a time/);
});
test('decodes split SSE events and multibyte characters', async () => {
  const bytes = new TextEncoder().encode(
    'data: {"choices":[{"delta":{"content":"Қазақша"}}]}\r\n\r\ndata: [DONE]\n',
  );
  async function* chunks() {
    for (const byte of bytes) yield Uint8Array.of(byte);
  }
  const events = [];
  for await (const event of readEvents(chunks())) events.push(event);
  assert.equal(events.length, 1);
  assert.equal(events[0].choices[0].delta.content, 'Қазақша');
});

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return `http://127.0.0.1:${server.address().port}`;
}
async function setup(t, respond) {
  const directory = mkdtempSync(path.join(tmpdir(), 'sana-stream-'));
  const model = createServer(respond);
  const modelUrl = await listen(model);
  let handler;
  const app = createServer((req, res) =>
    handler(req, res, () => {
      res.writeHead(404);
      res.end();
    }),
  );
  const origin = await listen(app);
  handler = chatMiddleware(
    {
      SANA_ORIGIN: origin,
      SANA_MODEL_URL: modelUrl,
      SANA_MODEL_KEY: 'test-fixture-key',
      SANA_SESSION_DIR: directory,
    },
    {
      prepare: async () => ({ direct: false, context: {}, event: { action: 'answer' } }),
      authenticate: async () => {},
      reserveRequest: () => () => {},
      accessState: () => ({ authenticated: true }),
    },
  );
  t.after(() => {
    app.closeAllConnections();
    app.close();
    model.closeAllConnections();
    model.close();
    rmSync(directory, { recursive: true, force: true });
  });
  const send = (body = { lang: 'ru', messages: [user('Test fixture')] }, headers = {}, signal) =>
    fetch(`${origin}/api/chat`, {
      method: 'POST',
      headers: { origin, 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal,
    });
  return { send, origin };
}

test('switching chats after cancellation preserves the streamed partial answer before history opens', async (t) => {
  const { send, origin } = await setup(t, (_, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.write('data: {"choices":[{"delta":{"content":"Preserved partial answer"}}]}\n\n');
  });
  const cookie = `sana_session=${randomUUID()}`;
  const chatId = randomUUID();
  const controller = new AbortController();
  const response = await send(
    {
      lang: 'ru',
      chatId,
      turnId: randomUUID(),
      question: 'Question',
      messages: [user('Question')],
    },
    { cookie },
    controller.signal,
  );
  const reader = response.body.getReader();
  let text = '';
  while (!text.includes('Preserved partial answer')) {
    const chunk = await reader.read();
    if (chunk.done) throw new Error('Stream ended before content');
    text += new TextDecoder().decode(chunk.value);
  }
  controller.abort();
  await reader.cancel().catch(() => {});
  const history = await fetch(`${origin}/api/conversations`, {
    method: 'POST',
    headers: { origin, cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'open', id: chatId }),
  });
  assert.equal(history.status, 200);
  const saved = (await history.json()).chat.turns[0];
  assert.equal(saved.status, 'stopped');
  assert.equal(saved.answer, 'Preserved partial answer');
});
test('rejects foreign and missing origins before calling model', async (t) => {
  let calls = 0;
  const { send } = await setup(t, (_, res) => {
    calls++;
    res.end();
  });
  for (const origin of ['', 'https://example.invalid'])
    assert.equal((await send(undefined, { origin })).status, 403);
  assert.equal(calls, 0);
});
test('streams content, excludes private reasoning, and reports completion', async (t) => {
  const { send } = await setup(t, async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const sent = JSON.parse(body);
    assert.equal(req.headers.authorization, 'Bearer test-fixture-key');
    assert.equal(sent.messages[0].role, 'system');
    assert.equal(sent.chat_template_kwargs.enable_thinking, false);
    assert.equal(sent.reasoning_format, 'deepseek');
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.end(
      'data: {"choices":[{"delta":{"reasoning_content":"private fixture"}}]}\n\ndata: {"choices":[{"delta":{"content":"Test answer"}}]}\n\ndata: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n',
    );
  });
  const response = await send();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const body = await response.text();
  assert.equal(body.includes('private fixture'), false);
  assert.deepEqual(body.trim().split('\n').map(JSON.parse), [
    { meta: { action: 'answer', access: { authenticated: true } } },
    { text: 'Test answer' },
    { done: true, truncated: false },
  ]);
});
test('incomplete model stream never becomes a successful answer', async (t) => {
  const { send } = await setup(t, (_, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.end('data: {"choices":[{"delta":{"content":"Partial"}}]}\n');
  });
  const body = await (await send()).text();
  assert.match(body, /interrupted/);
  assert.equal(body.includes('"done":true'), false);
});
test('upstream failures hide internal details and allow retry', async (t) => {
  const { send } = await setup(t, (_, res) => {
    res.writeHead(500);
    res.end('internal path and secret fixture');
  });
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await send();
    assert.equal(response.status, 200);
    const result = (await response.text()).trim().split('\n').map(JSON.parse);
    assert.deepEqual(result.at(-1), { error: 'unavailable' });
    assert.equal(JSON.stringify(result).includes('internal path'), false);
  }
});
