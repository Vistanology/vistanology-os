import { parse } from 'csv-parse/sync';
import ExcelJS from 'exceljs';
import { fromBufferPromise } from 'yauzl';
import { z } from 'zod';
import { ClinicConflict } from './clinic.js';
import type { ImportMatrix } from './schema.js';

export const importFormat = z.enum(['csv', 'xlsx']);
export const importSize = 2 * 1024 * 1024;
const expandedLimit = 8 * 1024 * 1024;
const maxRows = 500;
const maxColumns = 64;
const cellText = z.string().max(512);

function validateMatrix(rows: ImportMatrix['rows']) {
  if (rows.length < 2 || rows.length > maxRows + 1) throw new ClinicConflict('Envie entre 1 e 500 registros com cabeçalho.');
  const [header, ...records] = rows;
  if (!header?.cells.length || header.invalidFormula || header.cells.length > maxColumns) {
    throw new ClinicConflict('Informe um cabeçalho com até 64 colunas.');
  }
  if (rows.some((row) => row.cells.length > header.cells.length || !z.array(cellText).safeParse(row.cells).success)) {
    throw new ClinicConflict('Confira o número de colunas e o tamanho dos campos.');
  }
  return { columns: header.cells.map((label) => label.trim()), rows: records };
}

function readCsv(buffer: Buffer) {
  const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = firstLine.includes(';') && !firstLine.includes(',') ? ';' : ',';
  const rows = z.string().array().array().parse(parse(text, {
    delimiter, bom: true, skip_empty_lines: true, max_record_size: 16_384,
    relax_column_count: true, to: maxRows + 2,
  }));
  return validateMatrix(rows.map((cells) => ({ cells })));
}

async function validateArchive(buffer: Buffer) {
  const archive = await fromBufferPromise(buffer, { validateEntrySizes: true, strictFileNames: true });
  let expanded = 0;
  const names = new Set<string>();
  try {
    if (archive.entryCount > 150) throw new Error('Archive member limit exceeded.');
    for await (const entry of archive.eachEntry()) {
      if (names.has(entry.fileName) || /(?:externallinks|vbaproject|embeddings)\//i.test(entry.fileName)
        || /\.(?:bin|xlsm)$/i.test(entry.fileName) || (entry.generalPurposeBitFlag & 1) !== 0
        || entry.uncompressedSize > expandedLimit - expanded) throw new Error('Invalid archive member.');
      names.add(entry.fileName);
      if (entry.fileName.endsWith('/')) continue;
      const stream = await archive.openReadStreamPromise(entry);
      for await (const part of stream) {
        if (!Buffer.isBuffer(part)) throw new Error('Invalid archive content.');
        expanded += part.length;
        if (expanded > expandedLimit) throw new Error('Archive exceeds expanded size limit.');
      }
    }
  } finally {
    archive.close();
  }
  if (!names.has('xl/workbook.xml')) throw new Error('XLSX workbook missing.');
}

async function readWorkbook(buffer: Buffer) {
  await validateArchive(buffer);
  const workbook = new ExcelJS.Workbook();
  const input = new Uint8Array(buffer.length);
  input.set(buffer);
  await workbook.xlsx.load(input.buffer);
  const sheet = workbook.worksheets[0];
  if (!sheet || sheet.rowCount > maxRows + 1 || sheet.columnCount > maxColumns) {
    throw new ClinicConflict('Envie uma primeira aba com até 500 registros e 64 colunas.');
  }
  const records: ImportMatrix['rows'] = [];
  for (let rowNumber = 1; rowNumber <= sheet.rowCount; rowNumber++) {
    const row = sheet.getRow(rowNumber);
    let formula = false;
    const cells = Array.from({ length: sheet.columnCount }, (_, index) => {
      const cell = row.getCell(index + 1);
      if (cell.type === ExcelJS.ValueType.Formula) {
        formula = true;
        return '';
      }
      if (typeof cell.value === 'string' || typeof cell.value === 'number') return String(cell.value);
      return '';
    });
    if (rowNumber === 1 || formula || cells.some(Boolean)) records.push({ cells, invalidFormula: formula });
  }
  return validateMatrix(records);
}

export async function parsePatientSheet(buffer: Buffer, format: z.infer<typeof importFormat>) {
  if (!buffer.length || buffer.length > importSize) throw new ClinicConflict('Anexe um arquivo de até 2 MB.');
  try {
    return format === 'csv' ? readCsv(buffer) : await readWorkbook(buffer);
  } catch (error) {
    if (error instanceof ClinicConflict) throw error;
    throw new ClinicConflict('O arquivo não pôde ser lido. Use CSV UTF-8 ou uma planilha XLSX válida.');
  }
}
