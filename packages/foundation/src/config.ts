import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { z } from 'zod';

const databaseUrl = z.url({ protocol: /^postgres(?:ql)?$/ });
const appEnvironment = z.object({
  DATABASE_URL: databaseUrl,
  BETTER_AUTH_SECRET: z.string().min(32),
  APP_ORIGIN: z.url({ hostname: /^(?:127\.0\.0\.1|localhost)$/ }).default('http://127.0.0.1:5173'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
});

export function localDirectory() {
  const directory = process.env.VISTA_LOCAL_DIR;
  if (directory) return resolve(directory);
  if (process.env.LOCALAPPDATA) return join(process.env.LOCALAPPDATA, 'VistanologyOS', 'dev');
  throw new Error('Defina VISTA_LOCAL_DIR para usar uma pasta privada fora do repositório.');
}

function roleEnvironment(role: 'app' | 'worker' | 'migration') {
  const path = join(localDirectory(), role + '.env');
  const file = existsSync(path) ? parseEnv(readFileSync(path, 'utf8')) : {};
  return { ...file, ...process.env };
}

function verifyTestDatabase(url: string, isTest: boolean) {
  if (isTest && new URL(url).pathname !== '/vista_test') {
    throw new Error('Use exclusivamente o banco vista_test na suíte de integração.');
  }
  return url;
}

export function appConfig(isTest = false) {
  const env = roleEnvironment('app');
  const result = appEnvironment.safeParse({
    ...env,
    DATABASE_URL: isTest ? env.TEST_DATABASE_URL : env.DATABASE_URL,
  });
  if (!result.success) {
    throw new Error('Configuração da API incompleta. Verifique: ' + result.error.issues.map((i) => i.path.join('.')).join(', '));
  }
  verifyTestDatabase(result.data.DATABASE_URL, isTest);
  return result.data;
}

export function databaseConfig(role: 'worker' | 'migration', isTest = false) {
  const key = (isTest ? 'TEST_' : '') + role.toUpperCase() + '_DATABASE_URL';
  const result = databaseUrl.safeParse(roleEnvironment(role)[key]);
  if (!result.success) throw new Error('Verifique a configuração de ' + key + '.');
  return verifyTestDatabase(result.data, isTest);
}
