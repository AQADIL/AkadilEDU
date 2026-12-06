import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';

const root = fileURLToPath(new URL('.', import.meta.url));
const env = loadEnv('development', root, '');
for (const name of [
  'SANA_MODEL_EXECUTABLE',
  'SANA_MODEL_FILE',
  'SANA_VISION_FILE',
  'SANA_MODEL_URL',
  'SANA_MODEL_KEY_FILE',
]) {
  if (!env[name]) throw new Error(`Missing ${name}`);
}
const address = new URL(env.SANA_MODEL_URL);
if (
  address.protocol !== 'http:' ||
  !['127.0.0.1', 'localhost', '[::1]'].includes(address.hostname) ||
  !address.port
)
  throw new Error('Model server requires a loopback address and explicit port');
const child = spawn(
  env.SANA_MODEL_EXECUTABLE,
  [
    '--model',
    env.SANA_MODEL_FILE,
    '--api-key-file',
    env.SANA_MODEL_KEY_FILE,
    '--mmproj',
    env.SANA_VISION_FILE,
    '--host',
    address.hostname,
    '--port',
    address.port,
    '--ctx-size',
    '8192',
    '--parallel',
    '1',
    '--n-gpu-layers',
    'all',
    '--jinja',
    '--reasoning',
    'auto',
    '--reasoning-format',
    'deepseek',
    '--no-ui',
    '--threads',
    '4',
  ],
  { cwd: root, windowsHide: true, stdio: 'inherit' },
);
child.on('error', () => {
  process.stderr.write('Model process could not start.\n');
  process.exitCode = 1;
});
child.on('exit', (code) => {
  process.exitCode = code ?? 1;
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill());
