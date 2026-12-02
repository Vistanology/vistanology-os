/* global URL, process, console, setTimeout, setInterval, clearInterval */
import { spawn } from 'node:child_process';
import { connect } from 'node:net';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const stateDir = join(process.env.LOCALAPPDATA ?? root, 'VistanologyOS', 'dev');
const statePath = join(stateDir, 'process-health.json');
const definitions = {
  api: { args: ['--import', 'tsx', 'apps/api/src/main.ts'], cwd: root },
  worker: { args: ['--import', 'tsx', 'apps/worker/src/main.ts'], cwd: root },
  web: { args: [join(root, 'node_modules', 'vite', 'bin', 'vite.js')], cwd: join(root, 'apps', 'web') },
};

async function databaseReady() {
  return new Promise(resolve => {
    const socket = connect({ host: '127.0.0.1', port: 55432 });
    socket.setTimeout(1500);
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => resolve(false));
    socket.once('timeout', () => { socket.destroy(); resolve(false); });
  });
}

async function status() {
  let state;
  try { state = JSON.parse(await readFile(statePath, 'utf8')); }
  catch { state = null; }
  let supervisor = false;
  try { if (Number.isInteger(state?.supervisor)) { process.kill(state.supervisor, 0); supervisor = true; } }
  catch { /* stale state */ }
  const live = Object.fromEntries(Object.keys(definitions).map(name => {
    const pid = state?.processes?.[name]?.pid;
    try { if (Number.isInteger(pid)) process.kill(pid, 0); else return [name, false]; }
    catch { return [name, false]; }
    return [name, true];
  }));
  console.log(JSON.stringify({ database: await databaseReady(), supervisor,
    processes: live, recordedAt: state?.recordedAt ?? null }, null, 2));
  if (!supervisor || !Object.values(live).every(Boolean)) process.exitCode = 1;
}

if (process.argv.includes('--status')) {
  await status();
} else {
  if (!process.env.LOCALAPPDATA) throw new Error('LOCALAPPDATA é necessário para o estado local.');
  if (!await databaseReady()) throw new Error('PostgreSQL local indisponível. Execute npm run db:local primeiro.');
  await mkdir(stateDir, { recursive: true });
  try {
    const prior = JSON.parse(await readFile(statePath, 'utf8'));
    process.kill(prior.supervisor, 0);
    throw new Error('A supervisão local já está ativa. Use npm run dev:status.');
  } catch (error) {
    if (error?.message?.startsWith('A supervisão')) throw error;
  }
  const children = new Map();
  const starts = new Map();
  let stopping = false;
  async function record() {
    await writeFile(statePath, JSON.stringify({ supervisor: process.pid, recordedAt: new Date().toISOString(),
      processes: Object.fromEntries([...children].map(([name, child]) => [name,
        { pid: child.pid, startedAt: starts.get(name) }])) }, null, 2));
  }
  function launch(name) {
    if (stopping) return;
    const definition = definitions[name];
    const child = spawn(process.execPath, definition.args, { cwd: definition.cwd, stdio: 'inherit',
      env: { ...process.env, VISTA_SIMULATED_ONLY: '1' }, windowsHide: true });
    children.set(name, child);
    starts.set(name, new Date().toISOString());
    void record();
    console.log(`[dev] ${name} iniciado (PID ${child.pid}).`);
    child.once('exit', (code, signal) => {
      if (children.get(name) !== child) return;
      children.delete(name);
      void record();
      if (!stopping) {
        console.error(`[dev] ${name} encerrou (${code ?? signal}); reiniciando em 3s.`);
        setTimeout(() => launch(name), 3000);
      }
    });
    child.once('error', error => console.error(`[dev] ${name}: ${error.message}`));
  }
  for (const name of Object.keys(definitions)) launch(name);
  const heartbeat = setInterval(() => { void record(); }, 5000);
  function shutdown() {
    if (stopping) return;
    stopping = true;
    clearInterval(heartbeat);
    for (const child of children.values()) child.kill();
    children.clear();
    void record().finally(() => { process.exitCode = 0; });
  }
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}
