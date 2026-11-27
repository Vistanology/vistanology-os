import { chromium, expect } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { localDirectory } from '../packages/foundation/src/config.js';

const directory = 'reports/v1.1-visual-renaissance/after';
await mkdir(directory, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge' });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(10000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  async function capture(name: string, folder = directory) {
    await mkdir(folder, { recursive: true });
    await page.evaluate(() => document.fonts.ready.then(() => {}));
    await page.locator('img').evaluateAll((images) => Promise.all(images.map((element) => (element as HTMLImageElement).decode())));
    await page.screenshot({ path: join(folder, name + '.png'), fullPage: true, animations: 'disabled' });
    console.log(name);
  }
  await page.goto('http://127.0.0.1:5173/');
  await page.getByRole('heading', { name: 'Entre na sua conta', exact: true }).waitFor();
  await page.locator('.art').evaluate(async () => { const image = new Image(); image.src = '/vista-login.webp'; await image.decode(); });
  await capture('01-login');
  const password = await readFile(join(localDirectory(), 'demo-password.txt'), 'utf8');
  await page.getByRole('textbox', { name: 'E-mail', exact: true }).fill('alex@vista-demo.test');
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  const openClinic = page.getByRole('button', { name: 'Abrir Cali Saúde', exact: true });
  await openClinic.waitFor();
  await capture('02-central-vistanology');
  await openClinic.click();
  await page.getByRole('region', { name: 'Hoje na clínica', exact: true }).waitFor();
  for (const value of await page.locator('.task-link strong').all()) await expect(value).not.toHaveText('—');
  await capture('03-dashboard-cali');
  await capture('source-sans-3', 'reports/v1.1-visual-renaissance/comparisons');
  const alternative = await page.addStyleTag({ content: '.clinic-panel { font-family: "Segoe UI", sans-serif !important; }' });
  await capture('segoe-ui', 'reports/v1.1-visual-renaissance/comparisons');
  await alternative.evaluate((element) => element.parentNode?.removeChild(element));
  await page.getByRole('button', { name: 'Agenda', exact: true }).click();
  await page.getByRole('heading', { name: 'Agenda', exact: true }).waitFor();
  await page.getByLabel('Filtrar por profissional').waitFor();
  await capture('04-agenda');
  await page.locator('.timeline-event').first().click();
  await page.getByRole('dialog', { name: 'Detalhes do agendamento' }).waitFor();
  await capture('12-detalhe-agendamento');
  await page.getByRole('button', { name: 'Fechar detalhes', exact: true }).click();
  await page.getByRole('combobox', { name: 'Visualização', exact: true }).selectOption('week');
  await page.getByLabel('Calendário semanal', { exact: true }).waitFor();
  await capture('08-agenda-semanal');
  await page.getByRole('combobox', { name: 'Visualização', exact: true }).selectOption('day');
  await page.getByRole('button', { name: 'Recepção', exact: true }).click();
  await page.getByRole('list', { name: 'Fila da recepção', exact: true }).waitFor();
  await capture('05-recepcao');
  await page.getByRole('button', { name: 'Financeiro', exact: true }).click();
  await page.getByRole('table', { name: 'Obrigações financeiras', exact: true }).waitFor();
  await capture('06-financeiro');
  await page.getByRole('button', { name: 'Detalhes financeiros', exact: true }).first().click();
  await page.getByRole('dialog', { name: 'Detalhes da obrigação' }).waitFor();
  await capture('09-detalhe-financeiro');
  await page.keyboard.press('Escape');
  const modules = [
    ['Pacientes', '/patients/search', 'pacientes'], ['Equipe e cargos', '/team', 'equipe'],
    ['Convênios', '/insurance', 'convenios'], ['Lista de espera', '/waitlist', 'lista-espera'],
    ['Chat interno', '/chat', 'chat'], ['Relatórios mensais', '/reports', 'relatorios'], ['Auditoria', '/audit', 'auditoria'],
    ['Retornos', '/reception/returns', 'retornos'], ['Configurações do estabelecimento', '/clinic/settings', 'configuracoes'],
    ['Avisos da clínica', '/notices', 'notificacoes'], ['Agendamento online', '/public-booking', 'configuracao-publica'],
    ['Mudanças de horário', '/clinic/schedule-changes', 'aprovacoes'], ['Catálogo de atendimento', '', 'catalogo'],
  ] as const;
  for (const [label, endpoint, filename] of modules) {
    const response = endpoint ? page.waitForResponse((entry) => entry.url().includes(endpoint) && entry.status() === 200) : Promise.resolve();
    await page.getByRole('button', { name: label, exact: true }).click();
    await response;
    if (label === 'Chat interno') {
      await page.getByRole('button', { name: 'Ver mensagens', exact: true }).first().click();
      await page.getByRole('region', { name: 'Mensagens da conversa' }).waitFor();
    }
    for (const width of [320, 360, 390, 430, 768, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), label + ' em ' + width).toBe(true);
      if (width === 390 || width === 1440) await capture(filename, 'reports/v1.1-visual-renaissance/' + (width === 390 ? 'mobile' : 'desktop'));
    }
    await page.setViewportSize({ width: 1440, height: 900 });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Recepção', exact: true }).click();
  await page.getByRole('list', { name: 'Fila da recepção', exact: true }).waitFor();
  await capture('07-mobile-recepcao');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: 'Trocar estabelecimento', exact: true }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Abrir Cali Saúde', exact: true }).waitFor();
  await expect(page.locator('.environment-recent').first()).toBeVisible();
  await capture('11-central-acessos-recentes');
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await page.goto('http://127.0.0.1:5173/agendar/cali-saude');
  await page.getByRole('heading', { name: 'Cali Saúde', exact: true }).waitFor();
  await capture('10-agendamento-publico');
  await page.goto('http://127.0.0.1:5173/');
  await page.getByRole('heading', { name: 'Entre na sua conta', exact: true }).waitFor();
  await page.getByRole('textbox', { name: 'E-mail', exact: true }).fill('operacao@vista-demo.test');
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.getByRole('button', { name: 'Administração Vistanology', exact: true }).click();
  await page.getByRole('button', { name: 'Gerenciar Cali Saúde', exact: true }).click();
  await page.getByRole('region', { name: 'Dados comerciais' }).waitFor();
  for (const width of [320, 360, 390, 430, 768, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Administração em ' + width).toBe(true);
    if (width === 390 || width === 1440) await capture('administracao', 'reports/v1.1-visual-renaissance/' + (width === 390 ? 'mobile' : 'desktop'));
  }
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('textbox', { name: 'E-mail', exact: true }).fill('nina@vista-demo.test');
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await page.getByRole('button', { name: 'Abrir Cali Saúde', exact: true }).click();
  await page.getByRole('region', { name: 'Seus atendimentos de hoje' }).waitFor();
  await capture('profissional', 'reports/v1.1-visual-renaissance/desktop');
  await page.getByRole('button', { name: 'Recepção', exact: true }).click();
  await page.getByRole('list', { name: 'Fila da recepção', exact: true }).waitFor();
  const finish = page.getByRole('button', { name: 'Finalizar atendimento', exact: true });
  if (await finish.count()) {
    await finish.click();
    await page.getByRole('dialog', { name: 'Encerrar atendimento' }).waitFor();
    await capture('finalizacao', 'reports/v1.1-visual-renaissance/desktop');
    await page.setViewportSize({ width: 390, height: 844 });
    await capture('finalizacao', 'reports/v1.1-visual-renaissance/mobile');
    await page.getByRole('button', { name: 'Voltar para a fila', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  expect(errors).toEqual([]);
} finally { await browser.close(); }
