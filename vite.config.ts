import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const isShareBuild =
  (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.VITE_FATELOOM_FLAVOR === 'share';

export default defineConfig({
  plugins: [react()],
  ...(isShareBuild ? { envDir: './scripts/empty-env' } : {}),
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
  preview: {
    host: '127.0.0.1',
    port: 4173,
    strictPort: true,
  },
  build: {
    target: 'es2022',
    cssTarget: 'chrome61',
    sourcemap: false,
  },
});
