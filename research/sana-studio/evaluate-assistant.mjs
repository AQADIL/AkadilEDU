import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { loadEnv } from 'vite';
import { chatMiddleware } from './server/chat.mjs';
import { prepareAssistant, assistantState } from './server/assistant.mjs';
import { solvingCases, interactiveCases } from './evaluation-cases.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const env = loadEnv('development', root, '');
const output = path.join(
  root,
  'test-results',
  `assistant-${new Date().toISOString().replace(/[:.]/g, '-')}`,
);
mkdirSync(output, { recursive: true });
const activityFile = path.join(env.SANA_SESSION_DIR, '.last-request');
const activeFile = path.join(env.SANA_SESSION_DIR, '.active-request');
const lastRequest = () =>
  existsSync(activityFile) ? Number(readFileSync(activityFile, 'utf8')) : 0;
env.SANA_SESSION_DIR = path.join(output, 'sessions');
let handler;
const server = createServer((req, res) =>
  handler(req, res, () => {
    res.writeHead(404);
    res.end();
  }),
);
server.listen(0, '127.0.0.1');
await once(server, 'listening');
env.SANA_ORIGIN = `http://127.0.0.1:${server.address().port}`;
handler = chatMiddleware(env, {
  background: true,
  prepare: prepareAssistant,
  state: assistantState,
  authenticate: async (req) => {
    req.sanaUser = { uid: 'evaluation-fixture', email_verified: true };
  },
});
const results = [];
const cases = [
  ...solvingCases.flatMap((item) =>
    Object.entries(item.prompts).map(([lang, question]) => ({
      id: `${item.topic}-${lang}`,
      lang,
      question,
      expected: item.expected,
      action: 'solve',
    })),
  ),
  ...interactiveCases.flatMap((item) =>
    Object.entries(item.prompts).map(([lang, question]) => ({
      id: `${item.kind}-interactive-${lang}`,
      lang,
      question,
      kind: item.kind,
      action: 'interactive',
    })),
  ),
];
try {
  for (let index = 0; index < cases.length; index++) {
    const item = cases[index];
    while (
      Date.now() - lastRequest() < 5000 ||
      (existsSync(activeFile) && Date.now() - lastRequest() < 190000)
    )
      await new Promise((resolve) => setTimeout(resolve, 1000));
    const started = Date.now();
    const previousRequest = lastRequest();
    const controller = new AbortController();
    const watcher = setInterval(() => {
      if (lastRequest() > previousRequest) controller.abort();
    }, 100);
    try {
      const response = await fetch(new URL('/api/chat', env.SANA_ORIGIN), {
        method: 'POST',
        headers: { Origin: env.SANA_ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lang: item.lang,
          messages: [{ role: 'user', content: [{ type: 'text', text: item.question }] }],
        }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(190000)]),
      });
      const events = (await response.text()).trim().split('\n').map(JSON.parse);
      const meta = events.find((event) => event.meta)?.meta || {};
      const answer = events.map((event) => event.text || '').join('');
      const complete = events.some((event) => event.done && !event.truncated);
      const passed =
        complete &&
        meta.action === item.action &&
        (item.expected
          ? meta.calculation?.exact === item.expected
          : meta.activity?.kind === item.kind);
      if (meta.activity)
        writeFileSync(path.join(output, `${item.id}.json`), JSON.stringify(meta.activity));
      results.push({
        ...item,
        passed,
        complete,
        action: meta.action,
        calculation: meta.calculation,
        kind: meta.activity?.kind,
        answer,
        error: events.find((event) => event.error)?.error,
        seconds: (Date.now() - started) / 1000,
      });
    } catch (error) {
      if (controller.signal.aborted) {
        process.stdout.write(JSON.stringify({ id: item.id, yieldedToUser: true }) + '\n');
        index--;
        continue;
      }
      results.push({
        ...item,
        passed: false,
        error: error.name,
        seconds: (Date.now() - started) / 1000,
      });
    } finally {
      clearInterval(watcher);
    }
    writeFileSync(
      path.join(output, 'results.json'),
      JSON.stringify(
        {
          scope:
            '36 fixed local smoke cases; not population accuracy. Tool-result equality does not validate all explanatory prose. Auth identity is a fixture; access is tested separately.',
          results,
        },
        null,
        2,
      ),
    );
    process.stdout.write(
      JSON.stringify({
        id: item.id,
        passed: results.at(-1).passed,
        seconds: results.at(-1).seconds,
      }) + '\n',
    );
  }
} finally {
  server.closeAllConnections();
  server.close();
}
process.stdout.write(
  JSON.stringify({
    output,
    passed: results.filter((item) => item.passed).length,
    total: results.length,
  }) + '\n',
);
