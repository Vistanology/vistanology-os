import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import type { MonthlyMetrics } from '../../../packages/foundation/src/schema.js';

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const labels: ReadonlyArray<[keyof Omit<MonthlyMetrics, 'professionals'>, string, boolean?]> = [
  ['booked', 'Agendamentos', false], ['completed', 'Atendimentos concluídos'], ['cancelled', 'Cancelamentos'],
  ['absent', 'Faltas'], ['newPatients', 'Novos cadastros'], ['returns', 'Solicitações de retorno'],
  ['direct', 'Atendimentos particulares'], ['insurance', 'Atendimentos por convênio'],
  ['bookedMinutes', 'Minutos reservados'], ['billedCents', 'Valor cobrado', true], ['receivedCents', 'Caixa líquido', true],
  ['pendingCents', 'Pendente da competência', true], ['unbilledInsuranceCents', 'Convênios a faturar', true],
];

export function reportRows(name: string, period: string, revision: number, zone: string, metrics: MonthlyMetrics) {
  return [
    ['Vista Saúde', name],
    ['Competência', period.slice(0, 7), 'Versão', revision],
    ['Fuso', zone],
    [],
    ['Indicador', 'Valor', 'Unidade'],
    ...labels.map(([key, label, cents]) => [label, cents ? metrics[key] / 100 : metrics[key], cents ? 'BRL' : '']),
    [],
    ['Profissional', 'Agendamentos', 'Concluídos', 'Minutos reservados'],
    ...metrics.professionals.map((p) => [p.name, p.booked, p.completed, p.bookedMinutes]),
  ];
}

function csvCell(cell: string | number) {
  if (typeof cell === 'number') return String(cell);
  const safe = /^[\s\p{Cc}]*[=+@-]|^[\t\r\n]/u.test(cell) ? "'" + cell : cell;
  return '"' + safe.replaceAll('"', '""') + '"';
}

export async function monthlyExport(
  format: 'csv' | 'xlsx' | 'pdf', name: string, period: string, revision: number, zone: string, metrics: MonthlyMetrics,
) {
  const rows = reportRows(name, period, revision, zone, metrics);
  if (format === 'csv') return Buffer.from('\ufeff' + rows.map((row) => row.map(csvCell).join(';')).join('\r\n'));
  if (format === 'xlsx') {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Relatório mensal');
    sheet.columns = [{ width: 36 }, { width: 26 }, { width: 18 }, { width: 20 }];
    sheet.addRows(rows);
    sheet.getRow(1).font = { bold: true };
    sheet.getRow(5).font = { bold: true };
    return Buffer.from(await workbook.xlsx.writeBuffer());
  }

  const pdf = new PDFDocument({ size: 'A4', margin: 48, info: { Title: 'Relatório administrativo · Vista Saúde' } });
  const chunks: Buffer[] = [];
  const complete = new Promise<Buffer>((resolve, reject) => {
    pdf.on('data', (chunk: Buffer) => { chunks.push(chunk); });
    pdf.once('error', reject);
    pdf.once('end', () => resolve(Buffer.concat(chunks)));
  });
  pdf.fillColor('#123645').font('Helvetica-Bold').fontSize(22).text('Relatório administrativo');
  pdf.font('Helvetica').fontSize(12).text(name);
  pdf.fontSize(10).text(period.slice(0, 7) + ' · Versão ' + revision + ' · ' + zone).moveDown();
  labels.forEach(([key, label, cents]) => {
    pdf.text(label + '   ' + (cents ? currency.format(metrics[key] / 100) : metrics[key].toLocaleString('pt-BR')));
  });
  if (metrics.professionals.length) {
    pdf.moveDown().font('Helvetica-Bold').text('Distribuição por profissional').font('Helvetica');
    for (const p of metrics.professionals) {
      pdf.text(p.name + ' · ' + p.booked + ' agendados · ' + p.completed + ' concluídos · ' + p.bookedMinutes + ' min');
    }
  }
  pdf.end();
  return complete;
}
