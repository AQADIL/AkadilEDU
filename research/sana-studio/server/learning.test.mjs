import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadCatalog, searchCatalog, publicSource } from './catalog.mjs';
import { getSession, beginDiagnostic, gradeAnswer, buildPlan } from './learning.mjs';
import { assistantState, prepareAssistant, routeMessage } from './assistant.mjs';
import { createServer } from 'node:http';
import { once } from 'node:events';

function fixture(t) {
  const root = mkdtempSync(path.join(tmpdir(), 'sana-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const env = {
    SANA_COURSES_FILE: path.join(root, 'courses.json'),
    SANA_TRANSCRIPTS_DIR: path.join(root, 'transcripts'),
    SANA_SESSION_DIR: path.join(root, 'sessions'),
    SANA_COURSE_ORIGIN: 'https://example.invalid',
  };
  mkdirSync(env.SANA_TRANSCRIPTS_DIR);
  const lesson = (title, id, videoUrl) => ({
    title,
    videoUrl,
    duration: 120,
    quiz: {
      questions: [
        {
          id,
          text: `${title} fixture question`,
          options: ['A', 'B'],
          correct: 1,
          explanation: 'Fixture explanation',
        },
      ],
    },
  });
  writeFileSync(
    env.SANA_COURSES_FILE,
    JSON.stringify({
      fixture: {
        title: 'Fixture course',
        modules: {
          module: {
            title: 'Fixture module',
            lessons: {
              a: lesson('Үшбұрыш triangle', 'qa', 'https://youtu.be/abcdefghijk'),
              b: lesson('Function', 'qb', ''),
            },
          },
        },
      },
    }),
  );
  let cookie;
  const res = {
    setHeader: (_, value) => {
      cookie = value.split(';')[0];
    },
  };
  const req = { headers: {} };
  const session = getSession(req, res, env);
  req.headers.cookie = cookie;
  return { env, req, res, session, catalog: loadCatalog(env) };
}

test('course search links a real lesson without fabricating a timestamp', (t) => {
  const { catalog, env } = fixture(t);
  const hits = searchCatalog(catalog, 'triangle үшбұрыш');
  assert.equal(hits.length, 1);
  const source = publicSource(hits[0], env);
  assert.equal(source.start, null);
  assert.equal(new URL(source.href).searchParams.has('t'), false);
  assert.equal(source.durationSeconds, 7200);
  assert.equal(searchCatalog(catalog, 'unrelated').length, 0);
});

test('rejects wrong-language and unreviewed ASR while preserving real segment offsets', (t) => {
  const { env } = fixture(t);
  const file = path.join(env.SANA_TRANSCRIPTS_DIR, 'abcdefghijk.json');
  const transcript = {
    language: 'mn',
    source: 'local_asr',
    generated: true,
    segments: [{ text: 'triangle theorem', start: 137, duration: 12, reviewed: false }],
  };
  writeFileSync(file, JSON.stringify(transcript));
  assert.equal(loadCatalog(env).lessons[0].segments.length, 0);
  transcript.language = 'kk';
  writeFileSync(file, JSON.stringify(transcript));
  assert.equal(loadCatalog(env).lessons[0].segments.length, 0);
  transcript.segments[0].reviewed = true;
  writeFileSync(file, JSON.stringify(transcript));
  const hit = searchCatalog(loadCatalog(env), 'theorem')[0];
  assert.equal(hit.kind, 'transcript');
  assert.equal(hit.start, 137);
  assert.equal(new URL(publicSource(hit, env).href).searchParams.get('t'), '137');
});

test('diagnostic excludes answer keys and grades once, with safe retry', (t) => {
  const { session, catalog } = fixture(t);
  const question = beginDiagnostic(session, catalog, 'triangle');
  assert.equal('correct' in question, false);
  const answer = { token: question.token, questionId: question.id, choice: 0 };
  assert.throws(
    () => gradeAnswer(session, catalog, { ...answer, token: 'wrong' }),
    /staleQuestion/,
  );
  assert.throws(() => gradeAnswer(session, catalog, { ...answer, choice: 10 }), /request/);
  const result = gradeAnswer(session, catalog, answer);
  assert.equal(result.correct, false);
  assert.equal(result.expected, 'B');
  assert.deepEqual(gradeAnswer(session, catalog, answer), result);
  assert.equal(session.state.attempts.length, 1);
  assert.throws(() => gradeAnswer(session, catalog, { ...answer, choice: 1 }), /staleQuestion/);
});

test('plan prioritizes observed mistakes and does not call unseen topics weak', async (t) => {
  const { session, catalog, env } = fixture(t);
  const question = beginDiagnostic(session, catalog, 'triangle');
  gradeAnswer(session, catalog, { token: question.token, questionId: question.id, choice: 0 });
  const plan = await buildPlan(session, catalog, env);
  assert.equal(plan.observedAnswers, 1);
  assert.equal(plan.topics[0].status, 'needsPractice');
  assert.equal(plan.topics[0].wrong, 1);
  assert.equal(plan.topics[1].status, 'unassessed');
  assert.equal(plan.modelStatus, 'unavailable');
});

test('session state persists and stays isolated between browsers', (t) => {
  const { session, catalog, env, req, res } = fixture(t);
  const question = beginDiagnostic(session, catalog, 'triangle');
  assert.equal(assistantState(req, res, env).diagnostic.id, question.id);
  const other = assistantState({ headers: {} }, res, env);
  assert.equal(other.diagnostic, null);
  assert.equal(other.plan, null);
});

test('a typed option is graded without asking the language model', async (t) => {
  const { session, catalog, env, req, res } = fixture(t);
  beginDiagnostic(session, catalog, 'triangle');
  const history = [{ role: 'user', content: [{ type: 'text', text: '2' }] }];
  const result = await prepareAssistant(req, res, {}, history, env);
  assert.equal(result.direct, true);
  assert.equal(result.event.feedback.correct, true);
  assert.equal(result.event.diagnostic.position, 2);
});

test('model routing uses constrained actions and rejects invalid tool requests', async (t) => {
  let action = 'course_search';
  const server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const request = JSON.parse(body);
    assert.equal(request.response_format.type, 'json_schema');
    res.setHeader('Content-Type', 'application/json');
    res.end(
      JSON.stringify({
        choices: [{ message: { content: JSON.stringify({ action, query: 'triangle үшбұрыш' }) } }],
      }),
    );
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const env = {
    SANA_MODEL_URL: `http://127.0.0.1:${server.address().port}`,
    SANA_MODEL_KEY: 'test-only',
  };
  const history = [{ role: 'user', content: [{ type: 'text', text: 'Find triangles' }] }];
  assert.equal((await routeMessage(history, env)).action, 'course_search');
  action = 'delete_data';
  await assert.rejects(() => routeMessage(history, env), /request/);
});
