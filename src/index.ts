#!/usr/bin/env node

/**
 * GeoLeads — free Google Maps scraper and lead generation CLI.
 *
 *   geoleads "dentists in Jaipur" -l 20                 single search
 *   geoleads "gym in [city]" -p @india-top50 -c 3       many cities
 *   geoleads "[keyword] in [city]" -k kw.txt -p c.txt   keywords × cities
 *   geoleads "cafes in Pune" --grid 2                   whole city, cell by cell
 *   geoleads resume | ui | mcp | init | lists
 */

import path from 'path';
import { parseArgs } from './cli/index';
import { enableKeyControls } from './cli/keys';
import { runInit } from './cli/init';
import { runJob } from './core/job';
import { findLatestState, readState } from './core/store';
import { ensureBrowser, downloadChrome, BrowserNotFoundError } from './scraper/browser';
import { placesApiKey } from './scraper/placesApi';
import { installExitHandlers } from './utils/autosave';
import { availableLists, LISTS_DIR } from './utils/validators';
import { checkForUpdate } from './utils/update';
import logger from './utils/logger';
import type { JobConfig } from './types';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const VERSION: string = require('../package.json').version;

async function main(): Promise<void> {
  let args;
  try {
    args = parseArgs();
  } catch (err) {
    logger.error((err as Error).message);
    process.exit(1);
  }

  switch (args.command) {
    case 'mcp': {
      const { runMcpServer } = await import('./mcp/server');
      return runMcpServer(VERSION);
    }
    case 'ui': {
      installExitHandlers();
      logger.banner();
      const { startDashboard } = await import('./ui/server');
      return startDashboard({ port: args.port, open: args.open, version: VERSION });
    }
    case 'init':
      return runInit();
    case 'lists':
      logger.section('Built-in city lists');
      for (const name of availableLists()) logger.out(`    -p @${name}`);
      logger.out(`\n  Files: ${LISTS_DIR}\n`);
      return;
    case 'install-browser': {
      logger.banner();
      const executable = await downloadChrome(true);
      await ensureBrowser(executable);
      logger.success('Browser is ready.');
      return;
    }
    case 'resume': {
      const file = args.stateFile ? path.resolve(args.stateFile) : findLatestState();
      const state = file ? readState(file) : null;
      if (!file || !state) {
        logger.error(file ? `Not a GeoLeads state file: ${file}` : 'No unfinished run found in this folder. Pass the state file: geoleads resume path/to/leads.geoleads-state.json');
        process.exit(1);
      }
      return scrape({ ...state.config, resume: true }, 'normal', true);
    }
    case 'scrape':
      return scrape(args.job, args.logMode, args.updateCheck);
  }
}

async function scrape(job: JobConfig, logMode: 'normal' | 'quiet' | 'json', updateCheck: boolean): Promise<void> {
  installExitHandlers();
  logger.setMode(logMode);
  logger.banner();
  const update = updateCheck ? checkForUpdate(VERSION) : Promise.resolve('');

  const config: Record<string, string> = { Query: `"${job.query}"` };
  if (job.keywords.length) config.Keywords = `${job.keywords.length} (${job.keywords.slice(0, 3).join(', ')}${job.keywords.length > 3 ? '...' : ''})`;
  if (job.cities.length) config.Cities = `${job.cities.length} (${job.cities.slice(0, 4).join(', ')}${job.cities.length > 4 ? '...' : ''})`;
  if (job.grid) config.Grid = `${job.grid} km cells${job.area ? ` over ${job.area}` : ''}`;
  config.Limit = `${job.limit} per search`;
  config.Output = job.output || '';
  config.Source = job.placesApi ? 'Google Places API' : `Google Maps (${job.headful ? 'visible browser' : 'headless'}, ${job.concurrency} browser${job.concurrency > 1 ? 's' : ''})`;
  config.Websites = job.skipEmails ? 'Skipped' : `Visited for emails and audit${job.respectRobots ? ' (robots.txt respected)' : ''}`;
  config.Scoring = `${job.score}, sorted by ${job.sort}`;
  const filters = Object.entries(job.filters).filter(([k, v]) => v !== undefined && !(k === 'includeClosed' && !v)).map(([k, v]) => `${k}=${v}`);
  if (job.newOnly) filters.push('new only');
  if (filters.length) config.Filters = filters.join(', ');
  logger.printConfig(config);
  if (job.fast) logger.warn('Fast mode: shorter delays, higher risk of Google slowing you down.');

  if (job.placesApi) placesApiKey();
  if (!job.placesApi || !job.skipEmails) await ensureBrowser(job.chromePath);
  if (logMode === 'normal') {
    enableKeyControls();
    if (process.stdin.isTTY) logger.dim('Press p to pause, Ctrl+C to save and stop.');
  }

  const result = await runJob(job);

  if (logMode === 'normal' && result.groups.length === 1 && result.leads.length <= 30) logger.table(result.leads);
  if (!result.leads.length) {
    logger.warn('No leads found. Possible reasons:');
    logger.dim('  • Filters removed every result, or there are no results for this query');
    logger.dim('  • Google slowed the requests down (try later, or without --fast)');
    logger.dim('  Try --headful to watch the browser.');
  }
  const s = result.stats;
  const skipped = [
    s.duplicates && `${s.duplicates} duplicates`,
    s.filtered && `${s.filtered} filtered out`,
    s.seenBefore && `${s.seenBefore} seen before`,
    s.doNotContact && `${s.doNotContact} on do-not-contact list`,
  ].filter(Boolean);
  if (skipped.length) logger.info(`Skipped: ${skipped.join(', ')}.`);

  logger.printSummary({
    total: s.leads,
    succeeded: s.leads,
    elapsedMs: s.elapsedMs,
    outputPath: result.files.join('\n             '),
    outputSheets: result.groups.reduce((n, g) => n + g.sheets.size, 0),
  });
  for (const file of result.files) logger.result(file, { file, leads: s.leads });
  if (result.incomplete) logger.warn('The run did not finish. Continue it with: geoleads resume');

  const notice = await update;
  if (notice) logger.warn(notice);
  process.exit(0);
}

main().catch((err: Error) => {
  logger.error(err instanceof BrowserNotFoundError ? err.message : `Fatal error: ${err.message}`);
  process.exit(1);
});
