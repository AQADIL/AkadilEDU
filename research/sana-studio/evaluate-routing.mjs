import { loadEnv } from 'vite';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { identityIntent, routeMessage } from './server/assistant.mjs';
import { routingCases } from './routing-cases.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const env = loadEnv('development', root, '');
const lastFile = path.join(env.SANA_SESSION_DIR, '.last-request');
const activeFile = path.join(env.SANA_SESSION_DIR, '.active-request');
const last = () => (existsSync(lastFile) ? Number(readFileSync(lastFile, 'utf8')) : 0);
const results = [];
const output = path.join(
  root,
  'test-results',
  `routing-${new Date().toISOString().replace(/[:.]/g, '-')}.json`,
);
for (let index = 0; index < routingCases.length; index++) {
  const item = routingCases[index];
  while (Date.now() - last() < 5000 || (existsSync(activeFile) && Date.now() - last() < 190000))
    await new Promise((resolve) => setTimeout(resolve, 1000));
  const before = last();
  const controller = new AbortController();
  const watcher = setInterval(() => {
    if (last() > before) controller.abort();
  }, 100);
  const start = performance.now();
  try {
    const action = identityIntent(item.question)
      ? 'identity'
      : (
          await routeMessage(
            [{ role: 'user', content: [{ type: 'text', text: item.question }] }],
            env,
            AbortSignal.any([controller.signal, AbortSignal.timeout(60000)]),
            null,
          )
        ).action;
    results.push({
      ...item,
      action,
      passed: action === item.expected,
      seconds: (performance.now() - start) / 1000,
    });
  } catch (error) {
    if (controller.signal.aborted) {
      index--;
      continue;
    }
    results.push({ ...item, passed: false, error: error.name });
  } finally {
    clearInterval(watcher);
  }
  writeFileSync(
    output,
    JSON.stringify(
      {
        scope:
          '42 hand-written balanced routing checks in three languages; not a representative held-out classifier benchmark',
        results,
      },
      null,
      2,
    ),
  );
  process.stdout.write(JSON.stringify({ id: item.id, passed: results.at(-1).passed }) + '\n');
}
process.stdout.write(
  JSON.stringify({
    output,
    passed: results.filter((item) => item.passed).length,
    total: results.length,
  }) + '\n',
);
