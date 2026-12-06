import { loadEnv } from 'vite';
import { spawn } from 'node:child_process';
import { mkdir, readFile, rename, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('.', import.meta.url));
const env = loadEnv('development', root, '');
for (const key of ['SANA_FIREBASE_PROJECT', 'SANA_FIREBASE_CLI', 'SANA_COURSES_FILE']) {
  if (!env[key]) throw new Error(`${key} is required`);
}
const target = path.resolve(root, env.SANA_COURSES_FILE);
const pending = `${target}.pending`;
await mkdir(path.dirname(target), { recursive: true });
try {
  await new Promise((resolve, reject) => {
    const worker = spawn(
      process.execPath,
      [
        env.SANA_FIREBASE_CLI,
        'database:get',
        '/courses',
        '--project',
        env.SANA_FIREBASE_PROJECT,
        '--output',
        pending,
      ],
      { cwd: root, stdio: 'inherit', windowsHide: true },
    );
    worker.on('error', reject);
    worker.on('exit', (code) => (code === 0 ? resolve() : reject(new Error('Course sync failed'))));
  });
  const courses = JSON.parse((await readFile(pending, 'utf8')).replace(/^\uFEFF/, ''));
  if (!courses || typeof courses !== 'object' || Array.isArray(courses))
    throw new Error('Invalid course catalog');
  await rename(pending, target);
} finally {
  await rm(pending, { force: true });
}
