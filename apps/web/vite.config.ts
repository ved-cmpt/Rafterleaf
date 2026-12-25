import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { comparison } from './comparison.ts';

export default defineConfig({
  base: '/',
  plugins: [react(), comparison()],
  server: { host: '127.0.0.1', port: 5173 },
  preview: { host: '127.0.0.1', port: 4173 },
  test: { include: ['src/**/*.test.ts'] },
});
