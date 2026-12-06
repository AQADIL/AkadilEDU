import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadCatalog, searchCatalog, publicSource } from './catalog.mjs';
import { getSession, beginDiagnostic, gradeAnswer, buildPlan } from './learning.mjs';
import { assistantState, prepareAssistant, routeMessage, identityIntent } from './assistant.mjs';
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
  const req = { headers: {}, sanaUser: { uid: 'fixture', email_verified: true } };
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

test('creator profile responds without model latency and does not intercept proof requests', async (t) => {
  const { env, req, res } = fixture(t);
  const result = await prepareAssistant(
    req,
    res,
    { lang: 'ru' },
    [{ role: 'user', content: [{ type: 'text', text: 'Кто тебя создал?' }] }],
    env,
  );
  assert.equal(result.direct, true);
  assert.equal(result.event.identity.creator, 'Akadil ALish');
  assert.equal(result.event.identity.score, 140);
  assert.equal(identityIntent('Докажи результат Akadil ALish'), false);
  assert.equal(identityIntent('Кто автор романа Война и мир?'), false);
  assert.equal(identityIntent('У Akadil 5 книг. Он купил ещё 2. Сколько книг?'), false);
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

test('guest API calls cannot start practice, submit answers or read learning records', async (t) => {
  const { session, catalog, env, req, res } = fixture(t);
  const question = beginDiagnostic(session, catalog, 'triangle');
  delete req.sanaUser;
  const history = [{ role: 'user', content: [{ type: 'text', text: 'Practice' }] }];
  for (const body of [
    { practiceLessonId: 'a' },
    { answer: { token: question.token, questionId: question.id, choice: 1 }, uid: 'fixture' },
  ])
    await assert.rejects(prepareAssistant(req, res, body, history, env), /authRequired/);
  const state = assistantState(req, res, env);
  assert.equal(state.plan, null);
  assert.equal(state.diagnostic, null);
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

test('practice from a plan stays within the chosen lesson and retains past results', async (t) => {
  const { session, catalog, env, req, res } = fixture(t);
  const first = beginDiagnostic(session, catalog, 'triangle');
  gradeAnswer(session, catalog, { token: first.token, questionId: first.id, choice: 0 });
  const result = await prepareAssistant(
    req,
    res,
    { practiceLessonId: 'b' },
    [{ role: 'user', content: [{ type: 'text', text: 'Practice' }] }],
    env,
  );
  assert.equal(result.event.diagnostic.id, 'qb');
  assert.equal(result.event.diagnostic.total, 1);
  assert.equal(getSession(req, res, env).state.attempts.length, 1);
});

test('recent correct practice can move a previously weak topic to review', async (t) => {
  const { session, catalog, env } = fixture(t);
  session.state.attempts = [
    { questionId: 'qa', lessonId: 'a', correct: 0 },
    ...Array.from({ length: 8 }, () => ({ questionId: 'qa', lessonId: 'a', correct: 1 })),
  ];
  const plan = await buildPlan(session, catalog, env);
  assert.equal(plan.topics.find((topic) => topic.lessonId === 'a').status, 'review');
  assert.equal(plan.observedAnswers, 9);
});

test('focused practice starts with an unseen model recommendation from the same lesson', (t) => {
  const { session, catalog } = fixture(t);
  catalog.questions.push({ ...catalog.questions[0], id: 'adaptive' });
  session.state.plan = { topics: [{ lessonId: 'a', nextQuestionId: 'adaptive' }] };
  assert.equal(beginDiagnostic(session, catalog, '', 'a').id, 'adaptive');
  session.state.attempts.push({ questionId: 'adaptive', lessonId: 'a', correct: true });
  assert.equal(beginDiagnostic(session, catalog, '', 'a').id, 'qa');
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
