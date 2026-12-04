import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const entry = (path:string) => fileURLToPath(new URL(path,import.meta.url));

export default defineConfig({
  base:'./',
  plugins:[{
    name:'aline-brand-assets',
    async generateBundle() {
      for (const asset of ['vistanology-mark.svg','aero-optical.webp']) {
        this.emitFile({ type:'asset',fileName:asset,source:await readFile(entry('../public/'+asset)) });
      }
    },
  }],
  build:{
    rollupOptions:{
      input:{
        booking:entry('./index.html'),
        privacy:entry('./informacoes/privacidade.html'),
        terms:entry('./informacoes/termos.html'),
        deletion:entry('./informacoes/exclusao.html'),
      },
    },
  },
});
