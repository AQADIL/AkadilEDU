import { defineConfig, loadEnv } from 'vite';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { chatMiddleware } from './server/chat.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, root, '');
  return {
    plugins: [
      react(),
      {
        name: 'sana-chat',
        configureServer(server) {
          server.middlewares.use(chatMiddleware(env));
        },
      },
    ],
    envDir: root,
    server: {
      host: env.SANA_HOST,
      port: Number(env.SANA_PORT),
      strictPort: true,
      open: false,
      headers: {
        'Content-Security-Policy': "frame-src 'self' about:; object-src 'none'; base-uri 'self'",
      },
      fs: {
        allow: [root, fileURLToPath(new URL('../../node_modules', import.meta.url))],
        deny: [
          '**/.git/**',
          '**/*.pem',
          '**/*.key',
          '.env',
          '.env.*',
          '**/runtime/**',
          '**/models/**',
          '**/data/**',
          '**/server/**',
          '**/test-results/**',
        ],
      },
      watch: { ignored: ['**/runtime/**', '**/models/**', '**/data/**', '**/test-results/**'] },
    },
    build: { outDir: 'build' },
  };
});
