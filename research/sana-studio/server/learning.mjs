import { randomUUID, createHash } from 'node:crypto';
import { readFileSync, existsSync, mkdirSync, writeFileSync, renameSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { publicSource, searchCatalog } from './catalog.mjs';

export function getSession(req, res, env) {
  if (!env.SANA_SESSION_DIR) throw new Error('unavailable');
  const cookie = req.headers.cookie?.match(/(?:^|;\s*)sana_session=([a-f0-9-]{36})(?:;|$)/)?.[1];
  const id =
    cookie && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(cookie)
      ? cookie
      : randomUUID();
  const account = req.sanaUser?.uid && createHash('sha256').update(req.sanaUser.uid).digest('hex');
  const file = path.join(env.SANA_SESSION_DIR, account ? `user-${account}.json` : `${id}.json`);
  if (cookie !== id) {
    req.headers.cookie = `sana_session=${id}`;
    res.setHeader(
      'Set-Cookie',
      `sana_session=${id}; HttpOnly; SameSite=Strict; Path=/api; Max-Age=2592000`,
    );
  }
  const state = existsSync(file)
    ? JSON.parse(readFileSync(file, 'utf8'))
    : { attempts: [], diagnostic: null };
  return {
    state,
    save() {
      mkdirSync(env.SANA_SESSION_DIR, { recursive: true });
      writeFileSync(`${file}.pending`, JSON.stringify(state));
      renameSync(`${file}.pending`, file);
    },
  };
}

export function visibleQuestion(question, diagnostic, catalog) {
  return {
    id: question.id,
    text: question.text,
    options: question.options,
    lesson: catalog.lessons.find((item) => item.id === question.lessonId)?.title,
    position: diagnostic.index + 1,
    total: diagnostic.ids.length,
    token: diagnostic.token,
  };
}

export function beginDiagnostic(session, catalog, query, focusLessonId) {
  const existing = session.state.diagnostic;
  if (!focusLessonId && existing && existing.index < existing.ids.length) {
    const question = catalog.questions.find((item) => item.id === existing.ids[existing.index]);
    if (question) return visibleQuestion(question, existing, catalog);
  }
  const ranked = searchCatalog(catalog, query, 5).map((item) => item.lesson.id);
  const order = [
    ...new Set([
      ...ranked,
      ...catalog.lessons
        .filter((item) => catalog.questions.some((q) => q.lessonId === item.id))
        .map((item) => item.id),
    ]),
  ];
  let ids = order
    .filter((id) => catalog.questions.some((question) => question.lessonId === id))
    .slice(0, 5)
    .map((lessonId) => {
      const candidates = catalog.questions.filter((item) => item.lessonId === lessonId);
      const recommended = session.state.plan?.topics.find(
        (topic) => topic.lessonId === lessonId,
      )?.nextQuestionId;
      const adaptive = candidates.find(
        (item) =>
          item.id === recommended &&
          !session.state.attempts.some((attempt) => attempt.questionId === item.id),
      );
      if (adaptive) return adaptive.id;
      return (
        candidates.find(
          (item) => !session.state.attempts.some((attempt) => attempt.questionId === item.id),
        )?.id || candidates[0]?.id
      );
    })
    .filter(Boolean);
  if (focusLessonId) {
    const candidates = catalog.questions.filter((question) => question.lessonId === focusLessonId);
    const unseen = candidates.filter(
      (question) => !session.state.attempts.some((attempt) => attempt.questionId === question.id),
    );
    const recommended = session.state.plan?.topics.find(
      (topic) => topic.lessonId === focusLessonId,
    )?.nextQuestionId;
    unseen.sort(
      (left, right) => Number(right.id === recommended) - Number(left.id === recommended),
    );
    ids = [...unseen, ...candidates.filter((question) => !unseen.includes(question))]
      .slice(0, 5)
      .map((question) => question.id);
  }
  if (!ids.length) throw new Error('noQuestions');
  session.state.diagnostic = { token: randomUUID(), ids, index: 0 };
  session.save();
  return visibleQuestion(
    catalog.questions.find((item) => item.id === ids[0]),
    session.state.diagnostic,
    catalog,
  );
}

export function gradeAnswer(session, catalog, answer) {
  const diagnostic = session.state.diagnostic;
  const previous = session.state.lastAnswer;
  if (
    previous &&
    previous.token === answer?.token &&
    previous.questionId === answer?.questionId &&
    previous.choice === answer?.choice
  )
    return previous.result;
  if (
    !diagnostic ||
    answer?.token !== diagnostic.token ||
    answer?.questionId !== diagnostic.ids[diagnostic.index]
  )
    throw new Error('staleQuestion');
  const question = catalog.questions.find((item) => item.id === answer.questionId);
  if (
    !question ||
    !Number.isInteger(answer.choice) ||
    answer.choice < 0 ||
    answer.choice >= question.options.length
  )
    throw new Error('request');
  const correct = answer.choice === question.correct;
  session.state.attempts.push({
    questionId: question.id,
    lessonId: question.lessonId,
    selected: answer.choice,
    correct: Number(correct),
    timestamp: new Date().toISOString(),
  });
  diagnostic.index++;
  const next = catalog.questions.find((item) => item.id === diagnostic.ids[diagnostic.index]);
  const result = {
    correct,
    expected: question.options[question.correct],
    explanation: question.explanation,
    question: question.text,
    next: next ? visibleQuestion(next, diagnostic, catalog) : null,
    completed: !next,
  };
  session.state.lastAnswer = { ...answer, result };
  session.save();
  return result;
}

export async function learnerEstimates(session, catalog, env, signal) {
  const mapping =
    env.SANA_SKILL_MAP && existsSync(env.SANA_SKILL_MAP)
      ? JSON.parse(readFileSync(env.SANA_SKILL_MAP, 'utf8'))
      : {};
  const skill = (question) =>
    mapping[question.id]?.verified ? mapping[question.id].skill : `course:${question.lessonId}`;
  const history = session.state.attempts
    .map((attempt) => {
      const question = catalog.questions.find((item) => item.id === attempt.questionId);
      return question
        ? { skill: skill(question), question: question.id, correct: attempt.correct }
        : null;
    })
    .filter(Boolean);
  const mapped = catalog.questions.filter(
    (question) =>
      mapping[question.id]?.verified &&
      !session.state.attempts.some((attempt) => attempt.questionId === question.id),
  );
  const remaining = catalog.lessons
    .map((lesson) =>
      catalog.questions.find(
        (question) => question.lessonId === lesson.id && !mapped.includes(question),
      ),
    )
    .filter(Boolean);
  const candidates = [...mapped, ...remaining]
    .slice(0, 100)
    .map((question) => ({ skill: skill(question), question: question.id }));
  if (!env.SANA_PYTHON || !env.SANA_LEARNER_RUN || !candidates.length)
    return { status: 'unavailable', estimates: [] };
  const script = fileURLToPath(new URL('./predict-bridge.py', import.meta.url));
  return new Promise((resolve) => {
    const process = execFile(
      env.SANA_PYTHON,
      [
        script,
        '--run',
        env.SANA_LEARNER_RUN,
        ...(env.SANA_LEARNER_BOOST ? ['--boost', env.SANA_LEARNER_BOOST] : []),
      ],
      { timeout: 45000, maxBuffer: 1024 * 1024, windowsHide: true, signal },
      (error, stdout) => {
        if (error) return resolve({ status: 'unavailable', estimates: [] });
        try {
          resolve({ status: 'connected', ...JSON.parse(stdout) });
        } catch {
          resolve({ status: 'unavailable', estimates: [] });
        }
      },
    );
    process.stdin.end(JSON.stringify({ history, candidates }));
  });
}

export async function buildPlan(session, catalog, env, signal) {
  const model = await learnerEstimates(session, catalog, env, signal);
  const topics = catalog.lessons
    .filter((lesson) => catalog.questions.some((question) => question.lessonId === lesson.id))
    .map((lesson) => {
      const attempts = session.state.attempts.filter((attempt) => attempt.lessonId === lesson.id);
      const recent = attempts.slice(-8);
      const wrong = recent.filter((attempt) => !attempt.correct).length;
      const estimate = model.estimates
        ?.filter(
          (item) =>
            item.status === 'estimated' &&
            Number.isFinite(item.probability) &&
            catalog.questions.some(
              (question) => question.id === item.question && question.lessonId === lesson.id,
            ),
        )
        .sort((a, b) => Math.abs(a.probability - 0.7) - Math.abs(b.probability - 0.7))[0];
      return {
        lessonId: lesson.id,
        title: lesson.title,
        attempts: recent.length,
        wrong,
        status: !recent.length
          ? 'unassessed'
          : wrong / recent.length > 0.2
            ? 'needsPractice'
            : 'review',
        source: publicSource(
          { lesson, kind: 'lesson', text: lesson.title, start: null, end: null },
          env,
        ),
        nextQuestionId: estimate?.question || null,
        priority: recent.length ? (wrong + 1) / (recent.length + 2) + 1 : 0,
      };
    })
    .sort((a, b) => b.priority - a.priority);
  const plan = {
    observedAnswers: session.state.attempts.length,
    topics: topics.slice(0, 5),
    modelStatus: model.status,
    modelDomain: model.domain || null,
    modelVersion: model.model || null,
    modelEstimates: model.estimates || [],
    createdAt: new Date().toISOString(),
  };
  session.state.plan = plan;
  session.save();
  return plan;
}
