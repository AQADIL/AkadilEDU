import test from 'node:test';
import assert from 'node:assert/strict';
import { generateActivity, validateActivity } from './activities.mjs';
import { activityDocument } from '../src/activity.js';

test('accepts a self-contained activity with an actual event listener', () => {
  const result = validateActivity({
    title: 'Fixture',
    html: '<main><button id="answer" type="button">Check</button></main><script>document.getElementById("answer").addEventListener("click",()=>{document.getElementById("answer").textContent="Checked"})</script>',
  });
  assert.equal(result.title, 'Fixture');
  assert.ok(result.id);
});
test('rejects active external integrations and privileged browser access', () => {
  for (const html of [
    '<iframe src="x"></iframe>',
    '<form action="x"></form>',
    '<script>fetch("/api/state")</script>',
    '<script>parent.document.body.innerHTML="x"</script>',
    '<script>localStorage.getItem("secret")</script>',
    '<meta http-equiv="refresh" content="0;url=x">',
    '<button onclick="alert(1)">Run</button>',
  ])
    assert.throws(
      () => validateActivity({ title: 'Fixture', html: `<main>${html}</main>` }),
      /activity/,
    );
});
test('rejects empty or truncated artifact envelopes', () => {
  for (const value of [
    null,
    { title: '', html: '<main></main>' },
    { title: 'Fixture', html: 'x'.repeat(60001) },
  ])
    assert.throws(() => validateActivity(value), /activity/);
});
test('security policy precedes every byte of generated markup', () => {
  const source = activityDocument('<script>document.body.textContent="Fixture"</script>');
  assert.ok(source.indexOf('Content-Security-Policy') < source.indexOf('<script>'));
  for (const directive of [
    "connect-src 'none'",
    "frame-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
    "worker-src 'none'",
  ])
    assert.ok(source.includes(directive));
  assert.equal(source.includes('allow-same-origin'), false);
});

test('normalizes document wrappers without admitting refresh or external resources', () => {
  const result = validateActivity({
    title: 'Fixture',
    html: '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Fixture</title></head><body><main>Fixture</main></body></html>',
  });
  assert.equal(result.html, '<main>Fixture</main>');
});

test('compiles generated scripts but never executes them on the server', () => {
  assert.throws(
    () =>
      validateActivity({
        title: 'Fixture',
        html: '<main></main><script>const broken = ;</script>',
      }),
    /activitySyntax/,
  );
  validateActivity({
    title: 'Fixture',
    html: '<main></main><script>globalThis.activityFixtureExecuted = true;</script>',
  });
  assert.equal(globalThis.activityFixtureExecuted, undefined);
});

test('returns the reviewed activity instead of exposing the initial draft', async (t) => {
  const responses = [
    { title: 'Draft', html: '<main>Unchecked</main>' },
    { title: 'Reviewed', html: '<main>Checked</main>' },
  ];
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    calls.push(JSON.parse(options.body));
    return Response.json({
      choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(responses.shift()) } }],
    });
  });
  const result = await generateActivity(
    [{ role: 'user', content: [{ type: 'text', text: 'Create an exercise' }] }],
    'en',
    { SANA_MODEL_URL: 'http://localhost', SANA_MODEL_KEY: 'test' },
  );
  assert.equal(result.title, 'Reviewed');
  assert.equal(calls.length, 2);
  assert.ok(calls[1].messages.some((message) => message.content.includes('Unchecked')));
});

test('fails closed after invalid review and one failed repair', async (t) => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    calls++;
    return Response.json({
      choices: [
        {
          finish_reason: 'stop',
          message: {
            content: JSON.stringify({
              title: 'Unsafe',
              html: '<main><script>fetch("/secret")</script></main>',
            }),
          },
        },
      ],
    });
  });
  await assert.rejects(
    generateActivity(
      [{ role: 'user', content: [{ type: 'text', text: 'Create an exercise' }] }],
      'en',
      { SANA_MODEL_URL: 'http://localhost', SANA_MODEL_KEY: 'test' },
    ),
    /activity/,
  );
  assert.equal(calls, 3);
});
