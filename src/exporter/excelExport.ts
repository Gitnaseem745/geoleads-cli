/**
 * Export of results to Excel (.xlsx), CSV and JSON.
 *
 * Results are organised in groups (one file per keyword in multi-keyword mode),
 * each with sheets (one per city in batch mode). CSV and JSON flatten the sheets
 * and add Keyword and City columns instead.
 */

import ExcelJS from 'exceljs';
import fs from 'fs';
import path from 'path';
import logger from '../utils/logger';
import type { Business } from '../types';

export type OutputFormat = 'xlsx' | 'csv' | 'json';

export interface ExportGroup {
  /** Keyword of this file in multi-keyword mode, '' otherwise */
  keyword: string;
  /** Sheet name (city, or "Results") → leads */
  sheets: Map<string, Business[]>;
  /** Add a summary sheet (multi-keyword and batch modes) */
  summary: boolean;
  /** Cities still being scraped, marked "Partial" in the summary */
  inProgress?: Set<string>;
}

interface Column {
  header: string;
  width: number;
  value: (b: Business) => string | number | undefined;
  link?: (b: Business) => string;
  /** Leave out when no lead has a value */
  optional?: boolean;
}

const yesNo = (v: boolean | undefined) => (v === undefined ? '' : v ? 'Yes' : 'No');

export const LEAD_STATUSES = ['New', 'Called', 'Interested', 'Not interested', 'Won', 'Do not contact'];

export const COLUMNS: Column[] = [
  { header: 'Name', width: 34, value: (b) => b.name },
  { header: 'Score', width: 8, value: (b) => b.score },
  { header: 'Why', width: 40, value: (b) => b.scoreReasons },
  { header: 'Category', width: 22, value: (b) => b.category },
  { header: 'Rating', width: 8, value: (b) => b.rating },
  { header: 'Reviews', width: 9, value: (b) => b.reviews },
  { header: 'Phone', width: 18, value: (b) => b.phone },
  { header: 'Phone (Intl)', width: 18, value: (b) => b.phoneIntl },
  { header: 'WhatsApp', width: 28, value: (b) => b.whatsapp, link: (b) => b.whatsapp },
  { header: 'Email', width: 30, value: (b) => b.email, link: (b) => (b.email ? `mailto:${b.email}` : '') },
  { header: 'Email Type', width: 11, value: (b) => b.emailType },
  { header: 'Email Deliverable', width: 11, value: (b) => b.emailDeliverable },
  { header: 'All Emails', width: 36, value: (b) => b.emails.join(', ') },
  { header: 'Website', width: 36, value: (b) => b.website, link: (b) => b.website },
  { header: 'Website Status', width: 14, value: (b) => b.websiteStatus },
  { header: 'HTTPS', width: 8, value: (b) => yesNo(b.https) },
  { header: 'Mobile Friendly', width: 9, value: (b) => yesNo(b.mobileFriendly) },
  { header: 'Platform', width: 13, value: (b) => b.platform },
  { header: 'Address', width: 48, value: (b) => b.address },
  { header: 'Opening Hours', width: 40, value: (b) => b.hours },
  { header: 'Price', width: 10, value: (b) => b.priceLevel },
  { header: 'Business Status', width: 14, value: (b) => b.businessStatus },
  { header: 'Facebook', width: 30, value: (b) => b.facebook, link: (b) => b.facebook },
  { header: 'Instagram', width: 30, value: (b) => b.instagram, link: (b) => b.instagram },
  { header: 'Twitter/X', width: 30, value: (b) => b.twitter, link: (b) => b.twitter },
  { header: 'LinkedIn', width: 30, value: (b) => b.linkedin, link: (b) => b.linkedin },
  { header: 'Google Maps', width: 30, value: (b) => b.mapsUrl, link: (b) => b.mapsUrl },
  { header: 'Latitude', width: 11, value: (b) => b.latitude },
  { header: 'Longitude', width: 11, value: (b) => b.longitude },
  { header: 'Place ID', width: 28, value: (b) => b.placeId || b.cid },
  { header: 'Message', width: 50, value: (b) => b.message, optional: true },
];

/** Columns to show for these leads (optional ones only when some lead uses them). */
function columnsFor(leads: Business[]): Column[] {
  return COLUMNS.filter((c) => !c.optional || leads.some((b) => c.value(b)));
}

const TAB_COLORS = ['4472C4', '548235', 'BF8F00', 'C00000', '7030A0', '00B0F0'];
const BORDER = { style: 'thin' as const, color: { argb: 'D9E2F3' } };

function scoreColor(score: number): string {
  if (score >= 70) return 'C6EFCE';
  if (score >= 40) return 'FFEB9C';
  return 'FFC7CE';
}

function populateWorksheet(ws: ExcelJS.Worksheet, leads: Business[], columns: Column[]): void {
  const all = [{ header: '#', width: 5 }, ...columns, { header: 'Lead Status', width: 14 }, { header: 'Remarks', width: 36 }];
  ws.columns = all.map((c) => ({ header: c.header, width: c.width }));
  const statusCol = columns.length + 2;
  const remarksCol = columns.length + 3;

  const header = ws.getRow(1);
  header.font = { bold: true, color: { argb: 'FFFFFF' }, size: 11 };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '4472C4' } };
  header.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  header.height = 30;

  leads.forEach((b, i) => {
    const row = ws.addRow([i + 1, ...columns.map((c) => c.value(b) ?? ''), 'New', '']);
    row.alignment = { vertical: 'middle' };
    if (i % 2 === 0) row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'F2F7FC' } };

    columns.forEach((c, ci) => {
      const url = c.link?.(b);
      if (!url) return;
      const cell = row.getCell(ci + 2);
      cell.value = { text: String(c.value(b) || url), hyperlink: url } as ExcelJS.CellHyperlinkValue;
      cell.font = { color: { argb: '0563C1' }, underline: true };
    });

    if (b.score !== undefined) {
      const cell = row.getCell(columns.findIndex((c) => c.header === 'Score') + 2);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: scoreColor(b.score) } };
      cell.font = { bold: true };
      cell.alignment = { horizontal: 'center' };
    }

    row.getCell(statusCol).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: [`"${LEAD_STATUSES.join(',')}"`],
    };
    for (const col of [statusCol, remarksCol]) {
      const cell = row.getCell(col);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFDE7' } };
    }
  });

  ws.eachRow((row) => row.eachCell({ includeEmpty: true }, (cell) => {
    cell.border = { top: BORDER, left: BORDER, bottom: BORDER, right: BORDER };
  }));

  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, ws.rowCount), column: all.length } };
  ws.views = [{ state: 'frozen', ySplit: 1, xSplit: 2 }];
}

function addSummarySheet(wb: ExcelJS.Workbook, group: ExportGroup): void {
  const ws = wb.addWorksheet('Summary', { properties: { tabColor: { argb: 'FF6F00' } } });
  ws.columns = [
    { header: '#', width: 5 },
    { header: 'City', width: 25 },
    { header: 'Leads', width: 10 },
    { header: 'With Phone', width: 12 },
    { header: 'With Email', width: 12 },
    { header: 'No Website', width: 12 },
    { header: 'Avg Score', width: 11 },
    { header: 'Keyword', width: 30 },
    { header: 'Status', width: 13 },
  ];
  const header = ws.getRow(1);
  header.font = { bold: true, color: { argb: 'FFFFFF' }, size: 11 };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF6F00' } };
  header.height = 26;

  let i = 0;
  let total = 0;
  for (const [city, leads] of group.sheets) {
    total += leads.length;
    const scores = leads.map((b) => b.score).filter((s): s is number => s !== undefined);
    ws.addRow([
      ++i,
      city,
      leads.length,
      leads.filter((b) => b.phone).length,
      leads.filter((b) => b.email).length,
      leads.filter((b) => !b.website).length,
      scores.length ? Math.round(scores.reduce((a, s) => a + s, 0) / scores.length) : '',
      group.keyword,
      group.inProgress?.has(city) ? '⏳ Partial' : leads.length ? '✔ Done' : '⚠ Empty',
    ]);
  }
  const totals = ws.addRow(['', 'TOTAL', total, '', '', '', '', `${group.sheets.size} cities`, '']);
  totals.font = { bold: true };
  totals.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'E8F0FE' } };
  ws.views = [{ state: 'frozen', ySplit: 1 }];
}

async function renderXlsx(group: ExportGroup): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'GeoLeads (github.com/Gitnaseem745/geoleads-cli)';
  wb.created = new Date();

  if (group.summary) addSummarySheet(wb, group);
  const columns = columnsFor([...group.sheets.values()].flat());
  let i = 0;
  for (const [name, leads] of group.sheets) {
    const ws = wb.addWorksheet(uniqueSheetName(wb, name), { properties: { tabColor: { argb: TAB_COLORS[i++ % TAB_COLORS.length] } } });
    populateWorksheet(ws, leads, columns);
  }
  if (!wb.worksheets.length) populateWorksheet(wb.addWorksheet('Results'), [], columns);
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function csvCell(value: unknown): string {
  const text = value === undefined || value === null ? '' : String(value);
  // A leading = + - @ can run as a formula in spreadsheet apps. Phone numbers (+91 ...) are safe.
  const formula = /^[=@\t\r]/.test(text) || (/^[+-]/.test(text) && !/^[+-][\d\s()-]*$/.test(text));
  const safe = formula ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function renderCsv(groups: ExportGroup[]): Buffer {
  const leads = groups.flatMap((g) => [...g.sheets.values()].flat());
  const columns = columnsFor(leads);
  const lines = [['Keyword', 'City', ...columns.map((c) => c.header)].map(csvCell).join(',')];
  for (const b of leads) {
    lines.push([b.keyword, b.city, ...columns.map((c) => c.value(b))].map(csvCell).join(','));
  }
  // BOM so Excel opens UTF-8 (names in any script) correctly
  return Buffer.from('﻿' + lines.join('\r\n') + '\r\n', 'utf-8');
}

function renderJson(groups: ExportGroup[]): Buffer {
  const leads = groups.flatMap((g) => [...g.sheets.values()].flat());
  return Buffer.from(JSON.stringify(leads, null, 2) + '\n', 'utf-8');
}

export function outputFormat(file: string): OutputFormat {
  const ext = path.extname(file).toLowerCase().slice(1);
  if (ext === 'xlsx' || ext === 'csv' || ext === 'json') return ext;
  throw new Error('Output file must end in .xlsx, .csv or .json');
}

/** File contents for these groups in the given format. */
export async function renderGroups(groups: ExportGroup[], format: OutputFormat): Promise<Buffer> {
  if (format === 'csv') return renderCsv(groups);
  if (format === 'json') return renderJson(groups);
  return renderXlsx(groups[0] ?? { keyword: '', sheets: new Map(), summary: false });
}

/** File for one keyword in multi-keyword mode: leads.xlsx → leads_hair_salon.xlsx */
export function keywordFilePath(output: string, keyword: string): string {
  const { dir, name, ext } = path.parse(output);
  const slug = keyword
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, '')
    .trim()
    .replace(/\s+/g, '_')
    .substring(0, 40)
    .toLowerCase();
  return path.join(dir, `${name}_${slug || 'keyword'}${ext}`);
}

/** Copies written because the real file was locked: output path → copy path */
const lockedCopies = new Map<string, string>();

/** Output files already written by this run */
const writtenThisRun = new Set<string>();

/** Insert a suffix before the extension: leads.xlsx → leads.previous.xlsx */
export function withSuffix(filePath: string, suffix: string): string {
  const { dir, name, ext } = path.parse(filePath);
  return path.join(dir, `${name}.${suffix}${ext}`);
}

/** Rename, retrying briefly because antivirus/indexers lock new files on Windows. */
async function renameWithRetry(from: string, to: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fs.promises.rename(from, to);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code || '';
      if (attempt >= 4 || !['EPERM', 'EBUSY', 'EACCES'].includes(code)) throw err;
      await new Promise((r) => setTimeout(r, 100));
    }
  }
}

/**
 * Write a file atomically (temp file + rename), so being killed mid-save never
 * leaves a corrupt file. If the target is locked, e.g. open in Excel, a
 * ".unlocked-copy" file is written instead. Returns the path written.
 * @param keepPrevious - copy an existing file from an earlier run to ".previous" first
 */
export async function writeFileAtomic(outputPath: string, data: Buffer, keepPrevious = true): Promise<string> {
  const target = path.resolve(outputPath);
  fs.mkdirSync(path.dirname(target), { recursive: true });

  // Results are saved from the first lead on, so keep the last run's file around.
  if (!writtenThisRun.has(target)) {
    if (keepPrevious && fs.existsSync(target)) {
      const backup = withSuffix(target, 'previous');
      await fs.promises.copyFile(target, backup);
      logger.dim(`Existing file kept as: ${backup}`);
    }
    writtenThisRun.add(target);
  }

  const temp = withSuffix(target, 'tmp');
  await fs.promises.writeFile(temp, data);

  try {
    await renameWithRetry(temp, target);
  } catch {
    const copy = withSuffix(target, 'unlocked-copy');
    await renameWithRetry(temp, copy);
    if (!lockedCopies.has(target)) logger.warn(`${target} is open in another program. Saving to: ${copy}`);
    lockedCopies.set(target, copy);
    return copy;
  }

  const staleCopy = lockedCopies.get(target);
  if (staleCopy) {
    lockedCopies.delete(target);
    await fs.promises.rm(staleCopy, { force: true }).catch(() => {});
  }
  return target;
}

/**
 * Write all groups. Excel gets one file per group (keyword); CSV and JSON get
 * one file per keyword too, so the layout matches. Returns the paths written.
 */
export async function writeGroups(groups: ExportGroup[], output: string, keepPrevious = true): Promise<string[]> {
  const format = outputFormat(output);
  const perKeyword = groups.length > 1 || (groups[0]?.keyword ?? '') !== '';
  const files: string[] = [];
  for (const group of groups) {
    const file = perKeyword ? keywordFilePath(output, group.keyword) : output;
    files.push(await writeFileAtomic(file, await renderGroups([group], format), keepPrevious));
  }
  return files;
}

/** Simple export of a list of leads to one file (library helper). */
export async function exportLeads(leads: Business[], output: string): Promise<string> {
  const [file] = await writeGroups([{ keyword: '', sheets: new Map([['Results', leads]]), summary: false }], output, false);
  return file;
}

/**
 * Sanitize a string for use as an Excel sheet name.
 * Max 31 characters, no [ ] * ? / \
 */
export function sanitizeSheetName(name: string): string {
  let sanitized = name
    .replace(/[[\]*?/\\]/g, '')
    .replace(/:/g, '-')
    .trim();
  sanitized = sanitized
    .split(' ')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
  return sanitized.substring(0, 31) || 'Sheet';
}

/** Sheet names must be unique (case-insensitive); ExcelJS throws otherwise. */
export function uniqueSheetName(workbook: ExcelJS.Workbook, name: string): string {
  const base = sanitizeSheetName(name);
  const taken = new Set(workbook.worksheets.map((ws) => ws.name.toLowerCase()));
  let candidate = base;
  for (let i = 2; taken.has(candidate.toLowerCase()); i++) {
    const suffix = ` (${i})`;
    candidate = base.substring(0, 31 - suffix.length) + suffix;
  }
  return candidate;
}
