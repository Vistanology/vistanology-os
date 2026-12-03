import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

function publicAppShell(): Plugin {
  return {
    name: 'vista-public-app-shell',
    apply: 'build',
    generateBundle: {
      order: 'post',
      async handler(_output, bundle) {
        const publicNames = ['aurora-optical-mark.svg', 'aurora-symbol.svg', 'aero-optical.webp', 'aero-optical-mobile.webp', 'appearance.js', 'manifest.webmanifest', 'vista-192.png', 'vista-512.png', 'vista-login.webp', 'vistanology-mark.svg', 'vista-saude-mark.svg'];
        const worker = await readFile(new URL('./service-worker.js', import.meta.url), 'utf8');
        const hash = createHash('sha256').update(worker);
        const assets = ['/index.html'];
        for (const name of publicNames) {
          hash.update(await readFile(new URL('./public/' + name, import.meta.url)));
          assets.push('/' + name);
        }
        for (const [name, file] of Object.entries(bundle)) {
          if (name === 'index.html' && file.type === 'asset') hash.update(file.source);
          if (!name.startsWith('assets/')) continue;
          assets.push('/' + name);
          hash.update(name);
        }
        const build = { version: hash.digest('hex').slice(0, 16), assets: assets.sort() };
        this.emitFile({ type: 'asset', fileName: 'sw.js', source: worker.replace('= __VISTA_STATIC_BUILD__', '= ' + JSON.stringify(build)) });
      },
    },
  };
}

const local = {
  host: '127.0.0.1', port: 5173, strictPort: true,
  proxy: { '/api': 'http://127.0.0.1:3001' },
} as const;

export default defineConfig({
  plugins: [publicAppShell()],
  server: local,
  preview: {
    ...local,
    headers: {
      'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self';",
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    },
  },
});
