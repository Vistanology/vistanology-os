import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import console from 'node:console';

const root = fileURLToPath(new URL('..', import.meta.url));
const web = join(root, 'apps', 'web');
const testLockPort = 35432;
const [suite, ...args] = process.argv.slice(2);

async function reserve(port, message) {
  const server = createServer(socket => socket.destroy());
  try {
    server.listen({ port, host: '127.0.0.1', exclusive: true });
    await once(server, 'listening');
    return server;
  } catch (error) {
    if (error.code === 'EADDRINUSE') throw new Error(message, { cause: error });
    throw error;
  }
}

async function run(args, cwd = root) {
  const child = spawn(process.execPath, args, { cwd, stdio: 'inherit', windowsHide: true });
  const [code] = await once(child, 'close');
  if (code !== 0) {
    const error = new Error('Uma etapa da suíte foi interrompida ou falhou.');
    error.exitCode = code ?? 1;
    throw error;
  }
}

let lock;
try {
  if (!['integration', 'e2e', 'pwa'].includes(suite)) throw new Error('Escolha integration, e2e ou pwa.');
  lock = await reserve(testLockPort, 'Já há uma suíte com acesso a vista_test. Aguarde seu encerramento.');
  if (suite === 'integration') {
    await run(['node_modules/vitest/vitest.mjs', 'run', ...args]);
  } else {
    for (const port of [3001, 5173]) {
      const probe = await reserve(port, 'Porta ' + port + ' ocupada. Confira dev:status e encerre apenas o servidor correspondente.');
      probe.close();
      await once(probe, 'close');
    }
    if (suite === 'pwa') await run([join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build'], web);
    for (const task of ['migrate', 'seed']) {
      await run(['--import', 'tsx', 'scripts/database.ts', task, '--test']);
    }
    const config = suite === 'pwa' ? 'playwright.pwa.config.ts' : 'playwright.config.ts';
    await run(['node_modules/@playwright/test/cli.js', 'test', '--config', config, ...args]);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = error.exitCode ?? 1;
} finally {
  lock?.close();
}
