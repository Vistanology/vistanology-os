import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/pwa',
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:5173', channel: 'msedge', viewport: { width: 1440, height: 900 } },
  webServer: [
    { command: 'node --import tsx apps/api/src/main.ts', env: { VISTA_TEST: '1' }, url: 'http://127.0.0.1:3001/api/health' },
    { command: 'node ../../node_modules/vite/bin/vite.js preview', cwd: './apps/web', url: 'http://127.0.0.1:5173' },
  ],
});
