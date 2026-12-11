import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import ExcelJS from 'exceljs';
import { buildGrid, zoomForWidth, splitQuery } from '../src/scraper/geo';
import { renderGroups, writeGroups, keywordFilePath, uniqueSheetName, outputFormat, type ExportGroup } from '../src/exporter/excelExport';
import { buildTasks } from '../src/core/job';
import { LeadHistory, stateFileFor } from '../src/core/store';
import { buildJobConfig, parseArgs } from '../src/cli/index';
import { readListFile, availableLists, validateLimit } from '../src/utils/validators';
import { apiPlaceToBusiness } from '../src/scraper/placesApi';
import { jobFromForm } from '../src/ui/server';
import logger from '../src/utils/logger';
import { defaultJobConfig, emptyBusiness, type Business } from '../src/types';

logger.setMode('silent');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'geoleads-test-'));
const lead = (over: Partial<Business>): Business => ({ ...emptyBusiness(), name: 'Cafe', ...over });

test('buildGrid covers the bounds with cells of the given size', () => {
  const cells = buildGrid({ south: 18.4, north: 18.6, west: 73.7, east: 73.9 }, 5);
  assert.equal(cells.length, 5 * 5);
  for (const c of cells) assert.ok(c.lat > 18.4 && c.lat < 18.65 && c.zoom >= 10 && c.zoom <= 18);
  assert.throws(() => buildGrid({ south: 0, north: 10, west: 0, east: 10 }, 1), /maximum/);
});

test('zoomForWidth: smaller cells mean closer zoom', () => {
  assert.ok(zoomForWidth(1, 20) > zoomForWidth(10, 20));
});

test('splitQuery separates business type and area', () => {
  assert.deepEqual(splitQuery('cafes in Pune'), { keyword: 'cafes', area: 'Pune' });
  assert.deepEqual(splitQuery('dentists near Connaught Place, Delhi'), { keyword: 'dentists', area: 'Connaught Place, Delhi' });
  assert.equal(splitQuery('plumbers'), null);
});

test('buildTasks: keyword × city, and place links', async () => {
  const tasks = await buildTasks(defaultJobConfig({ query: '[keyword] in [city]', keywords: ['Gym', 'Spa'], cities: ['Pune', 'Delhi'] }));
  assert.deepEqual(tasks.map((t) => t.query), ['Gym in Pune', 'Gym in Delhi', 'Spa in Pune', 'Spa in Delhi']);
  assert.equal(tasks[0].group, 'Gym');
  assert.equal(tasks[1].sheet, 'Delhi');
  const place = await buildTasks(defaultJobConfig({ query: 'https://maps.app.goo.gl/abc' }));
  assert.equal(place[0].target.placeUrl, 'https://maps.app.goo.gl/abc');
});

test('CSV export escapes values and blocks spreadsheet formulas', async () => {
  const group: ExportGroup = { keyword: '', summary: false, sheets: new Map([['Results', [lead({ name: 'A, "B"', address: '=HYPERLINK("x")', city: 'Pune' })]]]) };
  const csv = (await renderGroups([group], 'csv')).toString('utf-8');
  assert.ok(csv.startsWith('﻿Keyword,City,Name'));
  assert.ok(csv.includes('"A, ""B"""'));
  assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`));
  const phone = (await renderGroups([{ keyword: '', summary: false, sheets: new Map([['R', [lead({ phone: '+91 98201 53592', address: '+cmd|calc' })]]]) }], 'csv')).toString('utf-8');
  assert.ok(phone.includes(',+91 98201 53592,'));
  assert.ok(phone.includes(",'+cmd|calc,"));
});

test('JSON export contains every field', async () => {
  const group: ExportGroup = { keyword: '', summary: false, sheets: new Map([['Results', [lead({ score: 80, emails: ['a@b.co'] })]]]) };
  const data = JSON.parse((await renderGroups([group], 'json')).toString('utf-8'));
  assert.equal(data[0].score, 80);
  assert.deepEqual(data[0].emails, ['a@b.co']);
});

test('Excel export: summary, one sheet per city, status dropdown', async () => {
  const group: ExportGroup = {
    keyword: 'Gym', summary: true, inProgress: new Set(['Delhi']),
    sheets: new Map([['Pune', [lead({ score: 90 })]], ['Delhi', [lead({ name: 'B' })]], ['delhi', []]]),
  };
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await renderGroups([group], 'xlsx') as any);
  assert.deepEqual(wb.worksheets.map((w) => w.name), ['Summary', 'Pune', 'Delhi', 'Delhi (2)']);
  const summary = wb.getWorksheet('Summary')!;
  assert.equal(summary.getRow(3).getCell(9).value, '⏳ Partial');
  const pune = wb.getWorksheet('Pune')!;
  const headers = (pune.getRow(1).values as string[]).slice(1);
  assert.equal(headers[0], '#');
  assert.equal(headers[headers.length - 2], 'Lead Status');
  assert.equal(pune.getRow(2).getCell(headers.length - 1).dataValidation.type, 'list');
});

test('writeGroups writes one file per keyword and keeps the previous file', async () => {
  const out = path.join(tmp, 'leads.csv');
  const groups: ExportGroup[] = ['Hair Salon', 'स्पा'].map((k) => ({ keyword: k, summary: false, sheets: new Map([['Pune', [lead({})]]]) }));
  const files = await writeGroups(groups, out);
  assert.deepEqual(files.map((f) => path.basename(f)), ['leads_hair_salon.csv', 'leads_स्पा.csv']);
  assert.equal(keywordFilePath('x.xlsx', '!!!'), 'x_keyword.xlsx');

  const single = path.join(tmp, 'single.json');
  fs.writeFileSync(single, '[]');
  await writeGroups([{ keyword: '', summary: false, sheets: new Map([['Results', [lead({})]]]) }], single);
  assert.equal(fs.readFileSync(path.join(tmp, 'single.previous.json'), 'utf-8'), '[]');
});

test('uniqueSheetName and outputFormat', () => {
  const wb = new ExcelJS.Workbook();
  wb.addWorksheet('Pune');
  assert.equal(uniqueSheetName(wb, 'pune'), 'Pune (2)');
  assert.equal(outputFormat('a.CSV'), 'csv');
  assert.throws(() => outputFormat('a.txt'));
});

test('LeadHistory remembers businesses between runs', async () => {
  const file = path.join(tmp, 'history.json');
  const first = LeadHistory.load(file);
  first.add('cid:1');
  assert.equal(first.seenBefore('cid:1'), false);
  await first.save();
  assert.equal(LeadHistory.load(file).seenBefore('cid:1'), true);
  assert.equal(path.basename(stateFileFor('out/leads.xlsx')), 'leads.geoleads-state.json');
});

test('CLI options become a job', () => {
  const parsed = parseArgs(['cafes in Pune', '--no-website', '--min-rating', '4', '-o', 'x.csv', '--score', 'web-design', '--no-update-check']);
  assert.equal(parsed.command, 'scrape');
  if (parsed.command !== 'scrape') return;
  assert.equal(parsed.job.filters.website, false);
  assert.equal(parsed.job.filters.minRating, 4);
  assert.equal(parsed.job.score, 'web-design');
  assert.equal(parsed.updateCheck, false);
  assert.equal(parseArgs(['resume']).command, 'resume');
  assert.equal(parseArgs(['--install-browser']).command, 'install-browser');
});

test('CLI validation errors', () => {
  assert.throws(() => buildJobConfig({ query: 'gym in [city]', limit: 10, output: 'a.xlsx' }), /cities file/);
  assert.throws(() => buildJobConfig({ query: 'gym', limit: 10, output: 'a.txt' }), /\.xlsx, \.csv or \.json/);
  assert.throws(() => validateLimit(500), /120/);
});

test('built-in lists are readable with @name', () => {
  assert.ok(availableLists().includes('india-top50'));
  assert.equal(readListFile('@india-top50', 'cities').length, 50);
  assert.throws(() => readListFile('@nope', 'cities'), /Unknown list/);
});

test('Places API results map to leads', () => {
  const b = apiPlaceToBusiness({
    id: 'ChIJx', displayName: { text: 'Cafe' }, rating: 4.5, userRatingCount: 12, businessStatus: 'CLOSED_PERMANENTLY',
    priceLevel: 'PRICE_LEVEL_MODERATE', location: { latitude: 1, longitude: 2 }, regularOpeningHours: { weekdayDescriptions: ['Mon: 9-5'] },
  });
  assert.equal(b.name, 'Cafe');
  assert.equal(b.businessStatus, 'Permanently closed');
  assert.equal(b.priceLevel, '$$');
  assert.equal(b.hours, 'Mon: 9-5');
});

test('dashboard form becomes a job', () => {
  const job = jobFromForm({ what: 'Gym\nSpa', where: 'Pune\nDelhi', limit: '5', website: 'without', format: 'csv' }, tmp);
  assert.equal(job.query, '[keyword] in [city]');
  assert.deepEqual(job.keywords, ['Gym', 'Spa']);
  assert.equal(job.filters.website, false);
  assert.ok(job.output!.endsWith('.csv'));
  assert.equal(jobFromForm({ what: 'cafes', where: 'Pune' }, tmp).query, 'cafes in Pune');
  assert.throws(() => jobFromForm({ what: '', where: 'Pune' }), /what kind/);
});
