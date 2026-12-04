import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/browser',
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:5173', channel: 'msedge' },
  webServer: [
    {
      command: 'node --import tsx apps/api/src/main.ts',
      env: { VISTA_TEST: '1', VISTA_ALINE_DEMO: '1' },
      url: 'http://127.0.0.1:3001/api/health',
    },
    {
      command: 'node ../../node_modules/vite/bin/vite.js --host 127.0.0.1',
      cwd: './apps/web',
      url: 'http://127.0.0.1:5173',
    },
  ],
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
});
