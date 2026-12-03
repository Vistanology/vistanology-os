import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, expect, type Cookie, type Locator, type Page } from '@playwright/test';
import axe from 'axe-core';
import { appConfig, localDirectory } from '../packages/foundation/src/config.js';
import { demo, demoCredentials } from '../packages/foundation/src/seed.js';
import { founderClinic, founderOwner } from './aurora-founder.js';

const settings = appConfig(false);
if (new URL(settings.DATABASE_URL).pathname !== '/vista_dev') throw new Error('Use o banco sintético de demonstração.');
const origin = settings.APP_ORIGIN;
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const { password } = await demoCredentials(localDirectory(), false);
const root = 'reports/v1.2-aurora-final';
const manifesto = join(root, 'visual-matrix.json');
const refresh = process.argv.includes('--refresh');
const assistiveAudit = process.argv.includes('--accessibility');
const scanOnly = process.argv.includes('--scan-only');
const diagnostics = process.argv.includes('--diagnostics');
if (scanOnly && !assistiveAudit) throw new Error('A varredura sem capturas requer --accessibility.');
const refreshed = new Set(['dashboard', 'fila-profissional', 'financeiro', 'permissoes', 'auditoria']);
const priority = new Set(['login', 'hub', 'seletor', 'agenda-dia', 'recepcao', 'ficha', 'finalizacao', 'financeiro', 'messenger', 'onboarding', 'agendamento-publico', 'control-center']);
const scenarios = [
  { mobile: false, appearance: 'light' }, { mobile: false, appearance: 'night' },
  { mobile: true, appearance: 'light' }, { mobile: true, appearance: 'night' },
] as const;
const sessions = new Map<string, Cookie[]>();
const galleryClinician = { email: 'davi@vista-demo.test', role: 'Profissional de odontologia', patient: 'Paciente Sintético Cali 3' };
type Capture = { id: string; title: string; organization: string; role: string; file: string; appearance: string;
  device: string; width: number; height: number; scale: number; capturedAt: string; state: string; applicationCommit?: string };
const previous = refresh ? JSON.parse(await readFile(manifesto, 'utf8')) as { commit: string; entries: Capture[] } : undefined;
const entries = previous?.entries.map(entry => ({ ...entry, applicationCommit: entry.applicationCommit ?? previous.commit })) ?? [] as Capture[];
const gaps: { id: string; device: string; appearance: string }[] = [];
const accessibility: { id: string; device: string; appearance: string; violations: { id: string; impact: string | null; nodes: number }[] }[] = [];
const browser = await chromium.launch({ channel: 'msedge' });
const bookingFile = join(localDirectory(), 'aurora-gallery-booking.txt');
let managementUrl = await readFile(bookingFile, 'utf8').then(value => {
  const url = new URL(value.trim());
  return url.origin === origin && url.pathname === '/reserva' ? url.href : undefined;
}).catch(() => undefined);

function button(page: Page | Locator, name: string) { return page.getByRole('button', { name, exact: true }); }
function heading(page: Page | Locator, name: string) { return page.getByRole('heading', { name, exact: true }); }
function region(page: Page, name: string) { return page.getByRole('region', { name, exact: true }); }

async function login(page: Page, email: string) {
  if (sessions.has(email)) {
    await page.context().addCookies(sessions.get(email)!);
  } else {
    const authenticate = () => page.request.post(origin + '/api/auth/sign-in/email', {
      headers: { origin }, data: { email, password },
    });
    let response = await authenticate();
    if (response.status() === 429) {
      const seconds = Number(response.headers()['retry-after']);
      const wait = Number.isFinite(seconds) && seconds > 0 ? seconds + 1 : 61;
      if (wait > 65) throw new Error('Limite de login local acima do tempo previsto.');
      await new Promise(resolve => setTimeout(resolve, wait * 1000));
      response = await authenticate();
    }
    if (!response.ok()) throw new Error('A autenticação sintética retornou HTTP ' + response.status() + '.');
  }
  await page.goto(origin);
  await expect(region(page, 'Aplicativos habilitados')).toBeVisible();
  if (!sessions.has(email)) sessions.set(email, await page.context().cookies());
}

async function openClinic(page: Page, name: string) {
  const launcher = region(page, 'Aplicativos habilitados');
  const picker = launcher.getByLabel('Estabelecimento');
  if (await picker.count()) await picker.selectOption({ label: name });
  await button(launcher, 'Vista Saúde ' + name).click();
  await expect(button(page, 'Trocar estabelecimento · ' + name)).toBeVisible();
}

async function reserveOnce(page: Page) {
  await page.getByRole('button', { name: /^Particular Consulte/ }).click();
  await button(page, 'Continuar').click();
  await page.getByRole('button', { name: /^Particular · / }).first().click();
  await button(page, 'Continuar').click();
  await page.getByRole('button', { name: /^Profissional · / }).first().click();
  await button(page, 'Continuar').click();
  const calendar = page.locator('.patient-calendar');
  const available = calendar.getByRole('button', { name: /· Disponível$/ });
  await calendar.waitFor();
  if (!await available.first().waitFor({ timeout: 2500 }).then(() => true).catch(() => false)) {
    await button(calendar, 'Próximo mês').click();
  }
  await expect(available.first()).toBeVisible({ timeout: 7000 });
  await available.first().click();
  await page.getByRole('group', { name: 'Horários disponíveis' }).getByRole('button').first().click();
  await button(page, 'Continuar').click();
  await page.getByLabel('Nome', { exact: true }).fill('Pessoa Sintética Galeria');
  await page.getByLabel('Telefone', { exact: true }).fill('(00) 90000-0912');
  await button(page, 'Revisar reserva').click();
  await button(page, 'Reservar horário').click();
  const link = page.getByRole('link', { name: 'Gerenciar minha reserva', exact: true });
  await link.waitFor();
  const path = await link.getAttribute('href');
  if (!path) throw new Error('Reserva sintética sem link de gerenciamento.');
  return new URL(path, origin).href;
}

try {
  if (!managementUrl) {
    const preparation = await browser.newPage({ reducedMotion: 'reduce' });
    try {
      await preparation.goto(origin + '/agendar/' + demo.cali.slug);
      managementUrl = await reserveOnce(preparation);
      await writeFile(bookingFile, managementUrl + '\n');
    } finally { await preparation.close(); }
  }
  const professional = await browser.newPage({ reducedMotion: 'reduce' });
  try {
    await login(professional, galleryClinician.email);
    await openClinic(professional, demo.cali.name);
    const station = region(professional, 'Minha estação');
    await expect(station.getByRole('list', { name: 'Fila da recepção' })).toBeVisible();
    const current = region(professional, 'Atendimento em andamento');
    if (!await current.isVisible()) {
      const visit = station.getByRole('listitem').filter({ hasText: galleryClinician.patient });
      await button(visit, 'Iniciar atendimento').click();
    }
    await expect(current).toBeVisible();
  } finally { await professional.close(); }
  for (const { mobile, appearance } of scenarios) {
    if (diagnostics && appearance === 'night') continue;
    const device = mobile ? 'mobile' : 'desktop';
    const folder = device + '-' + (appearance === 'night' ? 'dark' : 'light');
    const viewport = mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 };
    const context = await browser.newContext({ viewport, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile,
      reducedMotion: 'reduce', colorScheme: appearance === 'light' ? 'light' : 'dark' });
    const page = await context.newPage();
    page.setDefaultTimeout(7500);
    const pageErrors: string[] = [];
    page.on('pageerror', error => pageErrors.push(error.name));
    await mkdir(join(root, folder), { recursive: true });
    const capture = async (id: string, title: string, state: string, ready: () => Promise<unknown>, role = 'Proprietário e profissional',
      organization = demo.cali.name, fullPage = true) => {
      try {
        await ready();
        await expect(page.locator('html')).toHaveAttribute('data-appearance', appearance);
        if (assistiveAudit && priority.has(id)) {
          if (!await page.evaluate(() => 'axe' in window)) await page.addScriptTag({ content: axe.source });
          const violations = await page.evaluate(async () => {
            const result = await (window as unknown as { axe: typeof axe }).axe.run({
              runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'], resultTypes: ['violations'],
            });
            return result.violations.map(rule => ({ id: rule.id, impact: rule.impact ?? null, nodes: rule.nodes.length,
              targets: rule.nodes.map(node => node.target.map(String).join(' ')) }));
          });
          if (diagnostics && violations.length) console.log(JSON.stringify({ id, device, violations }));
          accessibility.push({ id, device, appearance, violations });
        }
        if (scanOnly || (refresh && !refreshed.has(id))) return;
        await page.evaluate(async () => { await document.fonts.ready; window.scrollTo(0, 0); });
        const file = folder + '/final-' + id + '.png';
        await page.screenshot({ path: join(root, file), fullPage, animations: 'disabled' });
        const entry = { id, title, organization, role, file, appearance, device, ...viewport, scale: 1, capturedAt: new Date().toISOString(), state, applicationCommit: commit };
        const existing = entries.findIndex(candidate => candidate.file === file);
        if (existing >= 0) entries[existing] = entry;
        else entries.push(entry);
        console.log(folder + ' ' + id);
      } catch (error) {
        gaps.push({ id, device, appearance });
        const brief = error instanceof Error ? error.message.split('\n').slice(0, 3).join(' ') : '';
        console.warn(folder + ' ' + id + ' não capturado. ' + brief.replace(/https?:\S+/g, '[endereço local]'));
      }
    };
    const navigate = async (name: string) => {
      if (mobile) await button(page, 'Mais').click();
      const menu = mobile ? page.getByRole('dialog', { name: 'Módulos da clínica' }) : page.getByRole('navigation', { name: 'Operação da clínica' });
      await button(menu, name).click();
    };
    const module = async (name: string, ready: Locator) => { await navigate(name); await expect(ready).toBeVisible(); };
    try {
      await page.goto(origin);
      await capture('login', 'Login', 'Formulário vazio', () => heading(page, 'Entre na sua conta').waitFor(), 'Visitante', 'Vistanology OS', false);
      await login(page, demo.professional.email);
      await capture('hub', 'Aurora Hub', 'Central pessoal e aplicativos permitidos', () => heading(page, 'Olá, Alex.').waitFor(), 'Proprietário e profissional', 'Vistanology OS');
      await openClinic(page, demo.cali.name);
      await capture('dashboard', 'Painel da clínica', 'Indicadores preenchidos e próximos atendimentos carregados', async () => {
        await expect(region(page, 'Hoje na clínica')).toBeVisible();
        const upcoming = region(page, 'Próximos atendimentos');
        await expect(upcoming.locator('.overview-visits li').first()).toBeVisible();
        await expect(upcoming.getByRole('status')).toHaveCount(0);
      });
      await capture('seletor', 'Seletor de estabelecimentos', 'Lista pesquisável de vínculos', async () => {
        await button(page, 'Trocar estabelecimento · ' + demo.cali.name).click();
        await page.getByRole('dialog', { name: 'Trocar estabelecimento' }).getByRole('searchbox').waitFor();
      }, 'Proprietário e profissional', demo.cali.name, false);
      if (await button(page, 'Fechar seletor').isVisible()) await button(page, 'Fechar seletor').click();
      const visual = page.getByRole('combobox', { name: 'Visualização', exact: true });
      await capture('agenda-dia', 'Agenda diária', 'Dia corrente', () => module('Agenda', page.locator(mobile ? '.agenda-mobile' : '.timeline-scroll')));
      for (const [id, title, view, selector] of [
        ['agenda-semana', 'Agenda semanal', 'week', mobile ? '.agenda-mobile' : '.week-scroll'],
        ['agenda-mes', 'Agenda mensal', 'month', '[aria-label="Calendário mensal"]'],
      ] as const) await capture(id, title, 'Período corrente', async () => { await visual.selectOption(view); await expect(page.locator(selector)).toBeVisible(); });
      await capture('recepcao', 'Recepção', 'Fila do dia atual', () => module('Recepção', page.getByRole('list', { name: 'Fila da recepção' })));
      await capture('retornos', 'Retornos', 'Solicitações de acompanhamento', () => module('Retornos', region(page, 'Retornos solicitados')));
      const patients = region(page, 'Pacientes');
      await capture('pacientes', 'Pacientes', 'Lista e paginação', () => module('Pacientes', page.getByRole('table', { name: 'Resultados de pacientes' })));
      await capture('importacao', 'Importação de pacientes', 'Entrada por arquivo sem envio', async () => {
        await patients.getByText('Importar pacientes', { exact: true }).click();
        await patients.getByRole('form', { name: 'Arquivo de pacientes' }).waitFor();
      });
      await capture('ficha', 'Ficha administrativa', 'Cadastro sintético identificado', async () => {
        await patients.getByRole('button', { name: /^Detalhes de Paciente Sintético/ }).first().click();
        await heading(patients, 'Visão geral e contatos').waitFor();
      });
      await capture('convenios', 'Convênios', 'Catálogo e plano sintético', () => module('Convênios', region(page, 'Condições do plano')));
      await capture('lista-espera', 'Lista de espera', 'Política e entradas selecionadas', () => module('Lista de espera', page.locator('.waitlist-policy')));
      await capture('financeiro', 'Financeiro', 'Saldos e obrigações', () => module('Financeiro', page.locator('.finance-summary')));
      await capture('messenger', 'Vista Messenger', 'Conversa da recepção', async () => {
        await module('Chat interno', page.getByRole('list', { name: 'Conversas' }));
        await page.getByRole('button', { name: 'Ver mensagens', exact: true }).first().click();
        await expect(region(page, 'Mensagens da conversa')).toContainText('Os horários de demonstração');
      });
      await capture('configuracoes', 'Configurações', 'Perfil e central especializada', () => module('Configurações do estabelecimento', region(page, 'Central de configurações especializadas')));
      await capture('equipe', 'Equipe', 'Membros e vínculos', () => module('Equipe e cargos', page.getByRole('list', { name: 'Membros da equipe' })));
      await capture('permissoes', 'Permissões', 'Cargos e permissões delegáveis', async () => {
        await page.getByText('Cargos e permissões', { exact: true }).click();
        await page.getByRole('group', { name: 'Permissões delegáveis' }).waitFor();
      });
      await capture('relatorios', 'Relatórios mensais', 'Competências da clínica', () => module('Relatórios mensais', region(page, 'Relatórios mensais')));
      await capture('auditoria', 'Auditoria da clínica', 'Histórico carregado com código original disponível', async () => {
        await module('Auditoria', heading(page, 'Auditoria administrativa'));
        await expect(page.getByRole('list', { name: 'Eventos de auditoria' }).getByRole('listitem').first()).toBeVisible();
      });

      await context.clearCookies();
      await login(page, galleryClinician.email);
      await openClinic(page, demo.cali.name);
      await capture('fila-profissional', 'Fila profissional', 'Fila carregada da estação de odontologia', async () => {
        const station = region(page, 'Minha estação');
        await expect(station.getByRole('list', { name: 'Fila da recepção' }).getByRole('listitem').first()).toBeVisible();
        await expect(station.getByText('Carregando fila…')).toHaveCount(0);
      }, galleryClinician.role);
      await capture('atendimento', 'Atendimento em andamento', 'Consulta sintética iniciada', () => region(page, 'Atendimento em andamento').waitFor(), galleryClinician.role);
      await capture('finalizacao', 'Finalização', 'Etapa de planejamento do retorno', async () => {
        await button(region(page, 'Atendimento em andamento'), 'Finalizar atendimento').click();
        await page.getByRole('dialog', { name: 'Encerrar atendimento' }).waitFor();
      }, galleryClinician.role, demo.cali.name, false);

      await context.clearCookies();
      await login(page, founderOwner.email);
      await openClinic(page, founderClinic.name);
      await capture('onboarding', 'Onboarding', 'Primeira etapa sem respostas', async () => {
        const title = heading(page, 'Prepare seu estabelecimento.');
        if (!await title.isVisible()) await navigate('Configurar clínica');
        await title.waitFor();
      }, 'Proprietária', founderClinic.name);

      await context.clearCookies();
      await login(page, demo.operator.email);
      await button(region(page, 'Aplicativos habilitados'), 'Abrir Administração Vistanology').click();
      await capture('control-center', 'Vistanology Control Center', 'Visão global da plataforma', () => expect(region(page, 'Visão geral da plataforma')).toContainText('Contratos vigentes'), 'Administrador global', 'Plataforma');
      const control = page.getByRole('navigation', { name: 'Navegação do Control Center' });
      await capture('contratos', 'Contratos', 'Contratos de demonstração', async () => {
        await button(control, 'Contratos').click();
        await expect(region(page, 'Contratos')).toContainText('registros nesta seleção');
      }, 'Administrador global', 'Plataforma');
      await capture('eventos', 'Eventos operacionais', 'Fila agregada de eventos', async () => {
        await button(control, 'Eventos operacionais').click();
        await expect(region(page, 'Eventos operacionais')).toContainText('Programados');
      }, 'Administrador global', 'Plataforma');

      await context.clearCookies();
      await page.goto(origin + '/agendar/' + demo.cali.slug);
      await capture('agendamento-publico', 'Agendamento público', 'Escolha de modalidade', () => page.getByRole('button', { name: /^Particular Consulte/ }).waitFor(), 'Visitante', demo.cali.name);
      await capture('gerenciar-reserva', 'Gerenciamento de reserva', 'Mesma reserva sintética nas quatro capturas', async () => {
        await page.goto(managementUrl!);
        await button(page, 'Atualizar reserva').waitFor();
      }, 'Visitante', demo.cali.name);
      if (pageErrors.length) console.warn(folder + ' erros JavaScript: ' + pageErrors.join(', '));
    } finally { await context.close(); }
  }
} finally {
  await browser.close();
  if (!scanOnly) await writeFile(manifesto, JSON.stringify({ commit, browser: 'Microsoft Edge', scenarios, entries, gaps }, null, 2) + '\n');
  if (assistiveAudit && !diagnostics) await writeFile(join(root, 'accessibility/axe-results.json'), JSON.stringify({ version: axe.version, checks: accessibility }, null, 2) + '\n');
}
if (gaps.length || (!scanOnly && entries.length !== 120)) throw new Error('A jornada de revisão ainda contém lacunas.');
if (assistiveAudit && !diagnostics && accessibility.length !== priority.size * scenarios.length) throw new Error('A amostra automatizada de acessibilidade está incompleta.');
