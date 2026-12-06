import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';

const root = fileURLToPath(new URL('.', import.meta.url));
const env = loadEnv('development', root, '');
for (const name of [
  'SANA_PYTHON',
  'SANA_COURSES_FILE',
  'SANA_TRANSCRIPTS_DIR',
  'SANA_ASR_EXECUTABLE',
  'SANA_ASR_MODEL',
  'SANA_FFMPEG',
  'SANA_VAD_MODEL',
]) {
  if (!env[name]) throw new Error(`Missing ${name}`);
}
const worker = spawn(
  env.SANA_PYTHON,
  ['-u', fileURLToPath(new URL('./server/index-videos.py', import.meta.url))],
  { cwd: root, env: { ...process.env, ...env }, stdio: 'inherit', windowsHide: true },
);
worker.on('error', () => {
  process.stderr.write('Video indexing could not start.\n');
  process.exitCode = 1;
});
worker.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => worker.kill());
