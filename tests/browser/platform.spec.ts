import { test, expect } from '@playwright/test';
import { join } from 'node:path';
import { databaseConfig, localDirectory } from '../../packages/foundation/src/config.js';
import { connect } from '../../packages/foundation/src/database.js';
import { demo, demoCredentials } from '../../packages/foundation/src/seed.js';

test('ativa uma clínica pelo painel comercial e encerra a sessão de operador', async ({ page }, testInfo) => {
  const { password } = await demoCredentials(localDirectory(), true);
  const client = connect(databaseConfig('migration', true));
  await client.pool.query("DELETE FROM auth_rate_limit WHERE key LIKE '127.0.0.1|%'");
  const { rows: [day] } = await client.pool.query<{ date: string }>(
    "select ((now() AT TIME ZONE 'America/Sao_Paulo')::date - 1)::text as date",
  ).finally(() => client.close());
  if (!day) throw new Error('Data de teste ausente.');
  await page.goto('/');
  await page.getByRole('textbox', { name: 'E-mail', exact: true }).fill(demo.operator.email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.getByRole('button', { name: 'Administração Vistanology', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Administração Vistanology' })).toBeVisible();
  await page.getByText('Novo estabelecimento', { exact: true }).click();
  const name = 'Operação sintética ' + crypto.randomUUID().slice(0, 6);
  await page.getByLabel('Nome do estabelecimento', { exact: true }).fill(name);
  await page.getByLabel('Identificador público', { exact: true }).fill('demo-' + crypto.randomUUID());
  await page.getByLabel('E-mail verificado do proprietário', { exact: true }).fill(demo.professional.email);
  await page.getByRole('button', { name: 'Criar estabelecimento suspenso', exact: true }).click();
  const data = page.getByRole('region', { name: 'Dados comerciais' });
  await expect(data.getByRole('heading', { name, exact: true })).toBeVisible();
  await data.getByLabel('Início', { exact: true }).fill(day.date);
  await data.getByLabel('Mensalidade em reais', { exact: true }).fill('150');
  await data.getByRole('checkbox', { name: 'Habilitar produto', exact: true }).check();
  await data.getByRole('button', { name: 'Salvar contrato', exact: true }).click();
  await expect(data.getByText('Ativo · Produto habilitado', { exact: true })).toBeVisible();
  await data.getByRole('button', { name: 'Cadastro e recursos', exact: true }).click();
  await data.getByRole('combobox', { name: 'Situação', exact: true }).selectOption('active');
  await data.getByRole('button', { name: 'Salvar situação', exact: true }).click();
  await expect(page.getByRole('listitem').filter({ hasText: name })).toContainText('Clínica pequena · Ativo');
  await page.screenshot({ path: join('reports', 'phase-10', testInfo.project.name + '-administracao.png'), fullPage: true });
  await page.getByLabel('Menu da conta').click();
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Entre na sua conta', exact: true })).toBeVisible();
});
