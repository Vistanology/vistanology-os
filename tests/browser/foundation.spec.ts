import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import { localDirectory } from '../../packages/foundation/src/config.js';
import { demo, demoCredentials } from '../../packages/foundation/src/seed.js';

test('autentica, troca o estabelecimento e encerra a sessão', async ({ page }, testInfo) => {
  const { password } = await demoCredentials(localDirectory(), true);
  const evidence = (name: string) => join('reports', 'phase-02', testInfo.project.name + '-' + name + '.png');
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Entre na sua conta' })).toBeVisible();
  await page.screenshot({ path: evidence('login') });
  await page.getByLabel('E-mail').fill(demo.professional.email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'Meus estabelecimentos' })).toBeVisible();
  await page.getByRole('button', { name: 'Abrir Cali Saúde' }).click();
  const active = page.getByRole('region', { name: 'Estabelecimento em uso' });
  await expect(active.getByRole('heading', { name: 'Cali Saúde', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Abrir Miss Fortune Saúde' }).click();
  await expect(active.getByRole('heading', { name: 'Miss Fortune Saúde', exact: true })).toBeVisible();
  await expect(active.getByRole('heading', { name: 'Cali Saúde', exact: true })).toHaveCount(0);
  await page.screenshot({ path: evidence('estabelecimentos') });

  await page.getByRole('button', { name: 'Conta', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Minha conta' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sessões ativas' })).toBeVisible();
  await page.getByLabel('Fuso horário pessoal').selectOption('America/Manaus');
  await page.getByRole('button', { name: 'Salvar preferência' }).click();
  await expect(page.getByRole('status')).toHaveText('Preferências atualizadas.');
  await page.getByRole('button', { name: 'Convites', exact: true }).click();
  await expect(page.getByText('Você não tem convites pendentes.')).toBeVisible();
  await page.getByRole('button', { name: 'Conta', exact: true }).click();
  await expect(page.getByLabel('Fuso horário pessoal')).toHaveValue('America/Manaus');
  await page.screenshot({ path: evidence('conta') });
  await page.getByLabel('Fuso horário pessoal').selectOption('America/Sao_Paulo');
  await page.getByRole('button', { name: 'Salvar preferência' }).click();
  await expect(page.getByRole('status')).toHaveText('Preferências atualizadas.');

  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Entre na sua conta' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Entre na sua conta' })).toBeVisible();
});
