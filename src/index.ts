#!/usr/bin/env node

/**
 * GeoLeads — Google Maps Business Leads Scraper
 *
 * Entry point: orchestrates CLI parsing, scraping, and Excel export.
 *
 * Usage (single query):
 *   geoleads "restaurants in Delhi" --limit=10 --output=results.xlsx
 *
 * Usage (batch mode — multi-city, sequential):
 *   geoleads "gym in [city]" --params=cities.txt --limit=10 -o gyms.xlsx
 *
 * Usage (fast parallel mode):
 *   geoleads "gym in [city]" -p cities.txt -l 20 -c 5 --fast --skip-emails -o gyms.xlsx
 *
 * Usage (multi-keyword × multi-city — bulk lead generation):
 *   geoleads "[keyword] [city]" -k keywords.txt -p cities.txt -c 5 --fast --skip-emails -o leads.xlsx
 *
 * Algorithm for multi-keyword mode:
 *   For each keyword K in keywords.txt:
 *     Scrape K across ALL cities in parallel (concurrency-limited worker pool)
 *     Export keyword results immediately → frees memory
 *   Time:  O(K * ceil(C / concurrency) * T_scrape)
 *   Space: O(C * N)  — only one keyword's city data in memory at a time
 */

import { parseArgs } from './cli/index';
import { scrapeGoogleMaps } from './scraper/mapsScraper';
import { deduplicateBusinesses } from './parser/extractData';
import { exportToExcel, exportBatchToExcel, exportMultiKeywordBatchToExcel } from './exporter/excelExport';
import logger from './utils/logger';
import { AutoSaver, installExitHandlers } from './utils/autosave';
import { ensureBrowser, downloadChrome, BrowserNotFoundError } from './scraper/browser';
import { setSpeed } from './utils/delay';
import type { Business } from './types';

async function main(): Promise<void> {
  installExitHandlers();
  logger.banner();

  if (process.argv.includes('--install-browser')) {
    const executable = await downloadChrome(true);
    await ensureBrowser(executable);
    logger.success('Browser is ready.');
    return;
  }

  let args;
  try {
    args = parseArgs();
  } catch (err) {
    logger.error((err as Error).message);
    process.exit(1);
  }

  const { query, limit, output, headful, batchMode, cities, keywords, multiKeywordMode, concurrency, fast, skipEmails, chromePath } = args;

  // Apply fast mode
  if (fast) {
    setSpeed(0.25); // 4x faster delays
    logger.warn('Fast mode enabled — delays reduced by 75%. Higher detection risk.');
  }

  // Fail early, with instructions, rather than once per query
  await ensureBrowser(chromePath);

  if (multiKeywordMode) {
    // Multi-keyword × multi-city mode
    await runMultiKeywordMode(query, limit, output, headful, keywords, cities, concurrency, skipEmails);
  } else if (batchMode) {
    await runBatchMode(query, limit, output, headful, cities, concurrency, skipEmails);
  } else {
    await runSingleMode(query, limit, output, headful, skipEmails);
  }
}

/**
 * Single query mode (original behavior).
 */
async function runSingleMode(query: string, limit: number, output: string, headful: boolean, skipEmails: boolean): Promise<void> {
  // Display session config
  const configMap: Record<string, string> = {
    'Query':   `"${query}"`,
    'Limit':   String(limit),
    'Output':  output,
    'Mode':    headful ? 'Headful (visible browser)' : 'Headless',
  };
  if (skipEmails) configMap['Emails'] = 'Skipped (--skip-emails)';
  logger.printConfig(configMap);

  const startTime = Date.now();

  logger.status('Starting scraper...');

  let collected: Business[] = [];
  const saver = new AutoSaver(() => exportToExcel(deduplicateBusinesses(collected), output));

  const rawResults = await scrapeGoogleMaps(query, limit, {
    headful,
    skipEmails,
    onProgress: (current: number, total: number) => {
      logger.status(`Processing listing ${current}/${total}...`);
    },
    onUpdate: (results) => {
      collected = results;
      saver.markDirty();
    },
  });

  // Clear any lingering status line
  process.stdout.write('\r\x1b[K');

  if (rawResults.length === 0) {
    logger.warn('No results were scraped. Possible reasons:');
    logger.dim('  • Google detected bot behavior');
    logger.dim('  • No results for this query');
    logger.dim('  • Network/timeout issues');
    logger.dim('');
    logger.dim('Try running with --headful to debug visually.');
    process.exit(0);
  }

  const results = deduplicateBusinesses(rawResults);
  const dupeCount = rawResults.length - results.length;
  if (dupeCount > 0) logger.info(`Removed ${dupeCount} duplicate entries.`);

  logger.table(results);

  // Export
  logger.status('Exporting to Excel...');
  let savedPath: string;
  try {
    savedPath = await saver.finish();
    logger.statusDone(`Excel file saved: ${savedPath}`);
  } catch (err) {
    logger.statusFail('Excel export failed.');
    logger.error((err as Error).message);
    process.exit(1);
  }

  const elapsed = Date.now() - startTime;

  logger.printSummary({
    total: results.length,
    succeeded: results.length,
    duplicatesRemoved: dupeCount,
    elapsedMs: elapsed,
    outputPath: savedPath,
  });
}

/**
 * Batch mode — scrape multiple cities with optional parallel processing.
 */
async function runBatchMode(queryTemplate: string, limit: number, output: string, headful: boolean, cities: string[], concurrency: number, skipEmails: boolean): Promise<void> {
  const configMap: Record<string, string> = {
    'Template':    `"${queryTemplate}"`,
    'Cities':      `${cities.length} (${cities.slice(0, 5).join(', ')}${cities.length > 5 ? '...' : ''})`,
    'Limit':       `${limit} per city`,
    'Concurrency': `${concurrency} browser${concurrency > 1 ? 's' : ''} in parallel`,
    'Output':      output,
    'Mode':        headful ? 'Headful' : 'Headless',
  };
  if (skipEmails) configMap['Emails'] = 'Skipped (--skip-emails)';
  logger.printConfig(configMap);

  if (concurrency > 1) {
    logger.warn(`Running ${concurrency} browsers in parallel. RAM usage will be higher.`);
  }

  const startTime = Date.now();

  const progress: BatchProgress = { data: new Map(), inProgress: new Set() };
  const saver = new AutoSaver(() => exportBatchToExcel(inCityOrder(progress.data, cities), output));
  progress.onUpdate = () => saver.markDirty();

  if (concurrency <= 1) {
    // Sequential mode (original behavior)
    await runSequentialBatch(queryTemplate, limit, headful, cities, skipEmails, progress);
  } else {
    // Parallel mode with worker pool
    await runParallelBatch(queryTemplate, limit, headful, cities, concurrency, skipEmails, progress);
  }
  const cityDataMap = progress.data;

  // Count total
  let totalScraped = 0;
  for (const data of cityDataMap.values()) {
    totalScraped += data.length;
  }

  // Export
  logger.status('Exporting all cities to Excel...');

  let savedPath: string;
  try {
    savedPath = await saver.finish();
    logger.statusDone(`Excel file saved: ${savedPath}`);
  } catch (err) {
    logger.statusFail('Batch Excel export failed.');
    logger.error((err as Error).message);
    process.exit(1);
  }

  const elapsed = Date.now() - startTime;

  logger.printSummary({
    total: totalScraped,
    succeeded: totalScraped,
    elapsedMs: elapsed,
    outputPath: savedPath,
    outputSheets: cityDataMap.size,
  });
}

/**
 * ═══════════════════════════════════════════════════════════════════
 * MULTI-KEYWORD × MULTI-CITY MODE
 * ═══════════════════════════════════════════════════════════════════
 *
 * Algorithm:
 *   for each keyword (sequential — keeps memory bounded):
 *     scrape keyword × ALL cities (parallel worker pool, concurrency-limited)
 *     export that keyword's data to its own .xlsx file
 *     release memory for next keyword
 *
 * Time Complexity:
 *   O(K × ⌈C/P⌉ × T)  where K=keywords, C=cities, P=concurrency, T=scrape time per query
 *
 * Space Complexity:
 *   O(C × N)  where N=average leads per city — only one keyword's data in memory
 *
 * Output Structure:
 *   One .xlsx per keyword, each containing:
 *     - Summary sheet (overview of all cities for that keyword)
 *     - One sheet per city with leads + Remarks column
 */
async function runMultiKeywordMode(
  queryTemplate: string,
  limit: number,
  output: string,
  headful: boolean,
  keywords: string[],
  cities: string[],
  concurrency: number,
  skipEmails: boolean,
): Promise<void> {
  const totalQueries = keywords.length * cities.length;

  logger.bulkModeHeader();

  const configMap: Record<string, string> = {
    'Template':    `"${queryTemplate}"`,
    'Keywords':    `${keywords.length} (${keywords.slice(0, 3).join(', ')}${keywords.length > 3 ? '...' : ''})`,
    'Cities':      `${cities.length} (${cities.slice(0, 5).join(', ')}${cities.length > 5 ? '...' : ''})`,
    'Total Runs':  `${totalQueries} queries (${keywords.length} keywords × ${cities.length} cities)`,
    'Limit':       `${limit} per query`,
    'Concurrency': `${concurrency} parallel browser${concurrency > 1 ? 's' : ''}`,
    'Output':      `${output} (one file per keyword)`,
  };
  if (skipEmails) configMap['Emails'] = 'Skipped (--skip-emails)';
  logger.printConfig(configMap);

  if (concurrency > 1) {
    logger.warn(`Running ${concurrency} browsers in parallel. RAM usage will be higher.`);
  }

  const startTime = Date.now();
  let grandTotal = 0;
  const allFiles: string[] = [];

  // Process one keyword at a time (sequential over keywords to keep memory low)
  for (let ki = 0; ki < keywords.length; ki++) {
    const keyword = keywords[ki];
    const keywordStartTime = Date.now();

    logger.keywordHeader(ki + 1, keywords.length, keyword);

    // Build the query template for this keyword
    const keywordQuery = queryTemplate.replace(/\[keyword\]/gi, keyword);

    // Scrape all cities for this keyword using the parallel worker pool
    const progress: BatchProgress = { data: new Map(), inProgress: new Set() };
    const saver = new AutoSaver(async () => {
      const keywordMap = new Map([[keyword, inCityOrder(progress.data, cities)]]);
      const [file] = await exportMultiKeywordBatchToExcel(keywordMap, output, progress.inProgress);
      return file;
    });
    progress.onUpdate = () => saver.markDirty();

    if (concurrency <= 1) {
      await runSequentialBatch(keywordQuery, limit, headful, cities, skipEmails, progress);
    } else {
      await runParallelBatch(keywordQuery, limit, headful, cities, concurrency, skipEmails, progress);
    }
    const cityDataMap = progress.data;

    // Count leads for this keyword
    let keywordTotal = 0;
    for (const data of cityDataMap.values()) {
      keywordTotal += data.length;
    }
    grandTotal += keywordTotal;

    // Export this keyword immediately (memory-efficient: release after export)
    try {
      allFiles.push(await saver.finish());
    } catch (err) {
      logger.error(`Export failed for keyword "${keyword}": ${(err as Error).message}`);
    }

    const keywordElapsed = Date.now() - keywordStartTime;
    logger.success(`Keyword "${keyword}": ${keywordTotal} leads across ${cities.length} cities in ${logger.formatMs(keywordElapsed)}`);

    // Clear reference to allow GC
    cityDataMap.clear();
  }

  const totalElapsed = Date.now() - startTime;

  logger.bulkSummary({
    grandTotal,
    keywords: keywords.length,
    cities: cities.length,
    totalQueries,
    elapsedMs: totalElapsed,
    files: allFiles,
  });
}

/** Results of a batch while it runs. */
interface BatchProgress {
  data: Map<string, Business[]>;
  /** Cities being scraped right now */
  inProgress: Set<string>;
  onUpdate?: () => void;
}

/** Parallel workers finish in any order; list cities as the user did. */
function inCityOrder(data: Map<string, Business[]>, cities: string[]): Map<string, Business[]> {
  const ordered = new Map<string, Business[]>();
  for (const city of cities) {
    const results = data.get(city);
    if (results) ordered.set(city, deduplicateBusinesses(results));
  }
  return ordered;
}

/**
 * Run batch cities one at a time (original sequential behavior).
 */
async function runSequentialBatch(queryTemplate: string, limit: number, headful: boolean, cities: string[], skipEmails: boolean, progress: BatchProgress): Promise<void> {
  const cityDataMap = progress.data;

  for (let c = 0; c < cities.length; c++) {
    const city = cities[c];
    const actualQuery = queryTemplate.replace(/\[city\]/gi, city);

    logger.cityHeader(c + 1, cities.length, city);
    logger.info(`Query: "${actualQuery}"`);

    logger.status(`Scraping ${city}...`);
    progress.inProgress.add(city);

    const rawResults = await scrapeGoogleMaps(actualQuery, limit, {
      headful,
      skipEmails,
      onProgress: (current: number, total: number) => {
        logger.status(`[${city}] Processing listing ${current}/${total}...`);
      },
      onUpdate: (results) => {
        cityDataMap.set(city, results);
        progress.onUpdate?.();
      },
    });
    progress.inProgress.delete(city);

    // Clear status line
    process.stdout.write('\r\x1b[K');

    if (rawResults.length === 0) {
      logger.warn(`No results for "${city}". Skipping.`);
      cityDataMap.set(city, []);
      continue;
    }

    const results = deduplicateBusinesses(rawResults);
    const dupeCount = rawResults.length - results.length;
    if (dupeCount > 0) logger.info(`Removed ${dupeCount} duplicates for ${city}.`);

    logger.success(`${city}: ${results.length} businesses scraped`);
    cityDataMap.set(city, results);

    // Pause between cities
    if (c < cities.length - 1) {
      logger.dim('  Waiting before next city...');
      await new Promise<void>((r) => setTimeout(r, 3000 + Math.random() * 2000));
    }
  }
}

/**
 * Run batch cities in parallel using a worker pool.
 * At most `concurrency` cities are scraped simultaneously.
 */
async function runParallelBatch(queryTemplate: string, limit: number, headful: boolean, cities: string[], concurrency: number, skipEmails: boolean, progress: BatchProgress): Promise<void> {
  const cityDataMap = progress.data;
  const totalCities = cities.length;

  // Track progress
  let completed = 0;

  // Create a queue of cities to process
  const queue = [...cities];

  /**
   * Process a single city — launched as a parallel worker.
   */
  async function processCity(city: string): Promise<void> {
    const actualQuery = queryTemplate.replace(/\[city\]/gi, city);
    const prefix = `[${city}] `;

    progress.inProgress.add(city);
    logger.info(`${prefix}Starting scrape → "${actualQuery}"`);

    try {
      const rawResults = await scrapeGoogleMaps(actualQuery, limit, {
        headful,
        skipEmails,
        logPrefix: prefix,
        onProgress: null, // Don't use spinners in parallel mode (they'd conflict)
        onUpdate: (results) => {
          cityDataMap.set(city, results);
          progress.onUpdate?.();
        },
      });

      if (rawResults.length === 0) {
        logger.warn(`${prefix}No results found.`);
        cityDataMap.set(city, []);
      } else {
        const results = deduplicateBusinesses(rawResults);
        const dupeCount = rawResults.length - results.length;
        cityDataMap.set(city, results);

        let msg = `${prefix}✔ ${results.length} businesses scraped`;
        if (dupeCount > 0) msg += ` (${dupeCount} dupes removed)`;
        logger.success(msg);
      }
    } catch (err) {
      logger.error(`${prefix}Failed: ${(err as Error).message}`);
      if (!cityDataMap.has(city)) cityDataMap.set(city, []);
    }
    progress.inProgress.delete(city);

    completed++;
    logger.progress(completed, totalCities, `${completed}/${totalCities} cities done`);
  }

  // Worker pool: process cities with limited concurrency
  const workers: Promise<void>[] = [];

  async function runWorker(): Promise<void> {
    while (queue.length > 0) {
      const city = queue.shift();
      if (!city) break;
      await processCity(city);
    }
  }

  // Launch N workers
  const workerCount = Math.min(concurrency, cities.length);
  logger.info(`Launching ${workerCount} parallel workers...`);

  for (let i = 0; i < workerCount; i++) {
    workers.push(runWorker());
  }

  // Wait for all workers to finish
  await Promise.all(workers);
}

main().catch((err: Error) => {
  logger.error(err instanceof BrowserNotFoundError ? err.message : `Fatal error: ${err.message}`);
  process.exit(1);
});
