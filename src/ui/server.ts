/**
 * Local web dashboard: `geoleads ui` serves a page on localhost (never on the
 * network) with a search form, live results and downloads.
 */

import http from 'http';
import path from 'path';
import { exec } from 'child_process';
import { runJob, type JobResult } from '../core/job';
import { isPaused, setPaused } from '../core/control';
import { renderGroups, type ExportGroup, type OutputFormat } from '../exporter/excelExport';
import { availableLists, readListFile } from '../utils/validators';
import logger, { type LogEvent } from '../utils/logger';
import { defaultJobConfig, SCORE_PRESETS, type Business, type JobConfig, type ScorePreset } from '../types';
import { dashboardHtml } from './page';

interface RunState {
  running: boolean;
  stopRequested: boolean;
  leads: Business[];
  result?: JobResult;
  config?: JobConfig;
  error?: string;
}

const run: RunState = { running: false, stopRequested: false, leads: [] };
const clients = new Set<http.ServerResponse>();

function broadcast(event: string, data: unknown): void {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) res.write(payload);
}

function lines(text: unknown): string[] {
  return String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
}

/** Turn the dashboard form into a job. */
export function jobFromForm(body: Record<string, any>, cwd = process.cwd()): JobConfig {
  const whats = lines(body.what);
  const wheres = String(body.where || '').trim().startsWith('@') ? readListFile(String(body.where).trim(), 'cities') : lines(body.where);
  if (!whats.length) throw new Error('Say what kind of business to look for.');
  if (!wheres.length && !body.grid) throw new Error('Say where to look.');

  const keywords = whats.length > 1 ? whats : [];
  const cities = wheres.length > 1 ? wheres : [];
  const what = keywords.length ? '[keyword]' : whats[0];
  const where = cities.length ? '[city]' : wheres[0];
  const query = where ? `${what} in ${where}` : what;

  const format: OutputFormat = ['csv', 'json'].includes(body.format) ? body.format : 'xlsx';
  const slug = (whats[0] + (wheres.length === 1 ? `-${wheres[0]}` : '')).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 40);
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');

  return defaultJobConfig({
    query,
    keywords,
    cities,
    limit: Math.max(1, Math.min(120, parseInt(body.limit, 10) || 20)),
    output: path.join(cwd, `geoleads-${slug || 'leads'}-${stamp}.${format}`),
    skipEmails: !body.emails,
    grid: parseFloat(body.grid) > 0 ? parseFloat(body.grid) : undefined,
    concurrency: Math.max(1, Math.min(5, parseInt(body.concurrency, 10) || 1)),
    score: (SCORE_PRESETS.includes(body.score) ? body.score : 'general') as ScorePreset,
    newOnly: !!body.newOnly,
    messageTemplate: body.message ? String(body.message) : undefined,
    filters: {
      website: body.website === 'with' ? true : body.website === 'without' ? false : undefined,
      hasPhone: !!body.hasPhone,
      hasEmail: !!body.hasEmail && !!body.emails,
      minRating: parseFloat(body.minRating) > 0 ? parseFloat(body.minRating) : undefined,
    },
  });
}

async function startRun(config: JobConfig): Promise<void> {
  Object.assign(run, { running: true, stopRequested: false, leads: [], result: undefined, config, error: undefined });
  setPaused(false);
  broadcast('state', { running: true, paused: false, output: config.output });
  try {
    run.result = await runJob(config, {
      onLead: (lead) => {
        run.leads.push(lead);
        broadcast('lead', lead);
      },
      onProgress: (p) => broadcast('progress', p),
      shouldStop: () => run.stopRequested,
    });
    broadcast('done', { files: run.result.files, leads: run.result.leads.length, stats: run.result.stats, incomplete: run.result.incomplete });
  } catch (err) {
    run.error = (err as Error).message;
    broadcast('failed', { message: run.error });
  } finally {
    run.running = false;
    setPaused(false);
    broadcast('state', { running: false, paused: false });
  }
}

function currentGroups(): ExportGroup[] {
  if (run.result) return run.result.groups;
  return [{ keyword: '', sheets: new Map([['Results', run.leads]]), summary: false }];
}

function readBody(req: http.IncomingMessage): Promise<Record<string, any>> {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 1_000_000) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function json(res: http.ServerResponse, status: number, data: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

function openBrowser(url: string): void {
  const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
  exec(cmd, () => {});
}

export function createDashboardServer(version: string): http.Server {
  logger.addListener((event: LogEvent) => {
    if (['info', 'success', 'warn', 'error', 'progress'].includes(event.level)) broadcast('log', event);
  });

  return http.createServer(async (req, res) => {
    const port = (req.socket.localPort ?? 0).toString();
    // Only this computer, and no other website (DNS rebinding, cross-site requests)
    const host = req.headers.host || '';
    if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(host)) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    const origin = req.headers.origin;
    if (req.method !== 'GET' && origin && origin !== `http://${host}`) {
      res.writeHead(403).end('Forbidden');
      return;
    }

    const url = new URL(req.url || '/', `http://${host}`);
    try {
      if (req.method === 'GET' && url.pathname === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data:" });
        res.end(dashboardHtml(version));
      } else if (req.method === 'GET' && url.pathname === '/api/info') {
        json(res, 200, { version, lists: availableLists(), running: run.running, paused: isPaused(), leads: run.leads, output: run.config?.output });
      } else if (req.method === 'GET' && url.pathname === '/api/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
        res.write(': connected\n\n');
        clients.add(res);
        req.on('close', () => clients.delete(res));
      } else if (req.method === 'POST' && url.pathname === '/api/run') {
        if (run.running) return json(res, 409, { error: 'A search is already running.' });
        const config = jobFromForm(await readBody(req));
        void startRun(config);
        json(res, 202, { output: config.output });
      } else if (req.method === 'POST' && url.pathname === '/api/stop') {
        run.stopRequested = true;
        setPaused(false);
        json(res, 200, { ok: true });
      } else if (req.method === 'POST' && url.pathname === '/api/pause') {
        setPaused(!isPaused());
        broadcast('state', { running: run.running, paused: isPaused() });
        json(res, 200, { paused: isPaused() });
      } else if (req.method === 'GET' && url.pathname === '/api/download') {
        const format = (['csv', 'json'].includes(url.searchParams.get('format') || '') ? url.searchParams.get('format') : 'xlsx') as OutputFormat;
        const data = await renderGroups(currentGroups(), format);
        const types = { xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv; charset=utf-8', json: 'application/json' };
        res.writeHead(200, { 'Content-Type': types[format], 'Content-Disposition': `attachment; filename="geoleads-leads.${format}"` });
        res.end(data);
      } else {
        res.writeHead(404).end('Not found');
      }
    } catch (err) {
      json(res, 400, { error: (err as Error).message });
    }
  });
}

export async function startDashboard(opts: { port: number; open: boolean; version: string }): Promise<void> {
  const server = createDashboardServer(opts.version);
  let port = opts.port;
  await new Promise<void>((resolve, reject) => {
    server.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EADDRINUSE' && port < opts.port + 20) server.listen(++port, '127.0.0.1');
      else reject(err);
    });
    server.listen(port, '127.0.0.1', () => resolve());
  });
  const url = `http://localhost:${port}`;
  logger.success(`Dashboard running at ${url}  (Ctrl+C to stop)`);
  logger.dim(`Files are saved in ${process.cwd()}`);
  if (opts.open) openBrowser(url);
  await new Promise(() => {}); // runs until Ctrl+C
}
