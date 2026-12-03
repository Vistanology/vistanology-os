import { test, expect } from '@playwright/test';
import { join } from 'node:path';
import { mkdir } from 'node:fs/promises';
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
  await page.emulateMedia({ colorScheme: testInfo.project.name === 'mobile' ? 'dark' : 'light' });
  await page.goto('/');
  await page.getByRole('textbox', { name: 'E-mail', exact: true }).fill(demo.operator.email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.getByRole('button', { name: 'Administração Vistanology', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Vistanology Control Center' })).toBeVisible();
  const navigation = page.getByRole('navigation', { name: 'Navegação do Control Center' });
  const folder = join('reports', 'v1.2-aurora-final', testInfo.project.name + (testInfo.project.name === 'mobile' ? '-dark' : '-light'));
  await mkdir(folder, { recursive: true });
  const viewport = page.viewportSize()!;
  for (const width of [320, 360, 390, 430, 768, 1024, 1280, 1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: viewport.height });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Control Center a ' + width + ' px').toBe(true);
  }
  await page.setViewportSize(viewport);
  if (testInfo.project.name === 'mobile') {
    await page.getByRole('button', { name: 'Mostrar próximas seções' }).click();
    await expect.poll(() => navigation.evaluate(node => node.scrollLeft)).toBeGreaterThan(0);
  }
  await expect(page.getByRole('region', { name: 'Visão geral da plataforma' })).toContainText('Contratos vigentes');
  await page.screenshot({ path: join(folder, 'control-overview.png'), fullPage: true });
  const overview = await page.request.get('/api/platform/control');
  expect(overview.ok(), await overview.text()).toBe(true);
  expect(await overview.json()).toMatchObject({ organizations: { total: expect.any(Number) }, queue: { scheduled: expect.any(Number) } });
  const audit = await page.request.post('/api/platform/control/search', { headers: { origin: await page.evaluate(() => location.origin) }, data: { section: 'audit', page: 1 } });
  expect(audit.ok(), await audit.text()).toBe(true);
  expect((await audit.json()).pageInfo.matched).toBeGreaterThanOrEqual(0);
  await navigation.getByRole('button', { name: 'Eventos operacionais', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Eventos operacionais' })).toContainText('Programados');
  await page.screenshot({ path: join(folder, 'control-events.png'), fullPage: true });
  await navigation.getByRole('button', { name: 'Produtos', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Produtos da plataforma' })).toContainText('Vista Saúde');
  await page.screenshot({ path: join(folder, 'control-products.png'), fullPage: true });
  for (const [section, filename] of [
    ['Contratos', 'contracts'], ['Pagamentos administrativos', 'payments'], ['Suporte', 'support'], ['Auditoria', 'audit'],
  ] as const) {
    await navigation.getByRole('button', { name: section, exact: true }).click();
    const region = page.getByRole('region', { name: section });
    await expect(region).toContainText('registros nesta seleção');
    await page.screenshot({ path: join(folder, 'control-' + filename + '.png'), fullPage: true });
  }
  await navigation.getByRole('button', { name: 'Organizações', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Administração Vistanology' })).toBeVisible();
  await expect(page.getByLabel('Nome do estabelecimento', { exact: true })).toBeHidden();
  await page.getByText('Novo estabelecimento', { exact: true }).click();
  const name = 'Operação sintética ' + crypto.randomUUID().slice(0, 6);
  await page.getByLabel('Nome do estabelecimento', { exact: true }).fill(name);
  await page.getByLabel('Identificador público', { exact: true }).fill('demo-' + crypto.randomUUID());
  await page.getByLabel('E-mail verificado do proprietário', { exact: true }).fill(demo.professional.email);
  await page.getByRole('button', { name: 'Criar estabelecimento suspenso', exact: true }).click();
  const data = page.getByRole('region', { name: 'Dados comerciais' });
  await expect(data.getByRole('heading', { name, exact: true })).toBeVisible();
  await expect(page.getByLabel('Nome do estabelecimento', { exact: true })).toBeHidden();
  await data.getByLabel('Início', { exact: true }).fill(day.date);
  await data.getByLabel('Mensalidade em reais', { exact: true }).fill('150');
  await data.getByRole('checkbox', { name: 'Habilitar produto', exact: true }).check();
  await data.getByRole('button', { name: 'Salvar contrato', exact: true }).click();
  await expect(data.getByText('Ativo · Produto habilitado', { exact: true })).toBeVisible();
  await data.getByRole('button', { name: 'Cadastro e recursos', exact: true }).click();
  await data.getByRole('combobox', { name: 'Situação', exact: true }).selectOption('active');
  await data.getByRole('button', { name: 'Salvar situação', exact: true }).click();
  await expect(page.getByRole('listitem').filter({ hasText: name })).toContainText('Clínica pequena · Ativo');
  await page.screenshot({ path: join(folder, 'control-organizations.png'), fullPage: true });
  await page.screenshot({ path: join('reports', 'phase-10', testInfo.project.name + '-administracao.png'), fullPage: true });
  await navigation.getByRole('button', { name: 'Auditoria', exact: true }).click();
  const auditRegion = page.getByRole('region', { name: 'Auditoria', exact: true });
  await auditRegion.getByLabel('Buscar registros').fill(name);
  await auditRegion.getByRole('button', { name: 'Buscar', exact: true }).click();
  const creation = auditRegion.getByRole('listitem').filter({ hasText: 'Estabelecimento criado' });
  await expect(creation).toContainText(name);
  await creation.getByText('Detalhes técnicos', { exact: true }).click();
  await expect(creation.getByText('platform.organization.created', { exact: true })).toBeVisible();
  await page.evaluate(() => window.scrollTo({ top: 0 }));
  await page.screenshot({ path: join(folder, 'fin-g-auditoria.png'), fullPage: true });
  await page.getByRole('button', { name: /Menu da conta/ }).click();
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Entre na sua conta', exact: true })).toBeVisible();
  expect((await page.request.get('/api/platform/control')).status()).toBe(401);
});
