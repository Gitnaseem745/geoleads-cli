/**
 * GeoLeads as a library.
 *
 *   import { scrape } from 'geoleads';
 *   const leads = await scrape('dentists in Jaipur', { limit: 20, filters: { website: false } });
 */

import { runJob, type JobHooks, type JobResult } from './core/job';
import { ensureBrowser } from './scraper/browser';
import logger, { type LogMode } from './utils/logger';
import { defaultJobConfig, type Business, type JobConfig } from './types';

export interface ScrapeOptions extends Partial<Omit<JobConfig, 'query'>> {
  /** Print progress to the terminal (default: silent) */
  verbose?: boolean;
  /** Called for each lead as soon as it is ready */
  onLead?: (lead: Business) => void;
  /** Return true to stop early; leads found so far are returned */
  shouldStop?: () => boolean;
}

let running: Promise<unknown> = Promise.resolve();

/** Run a full job and get every detail back (files written, stats, groups). */
export async function scrapeDetailed(query: string, options: ScrapeOptions = {}): Promise<JobResult> {
  const { verbose, onLead, shouldStop, ...overrides } = options;
  const config = defaultJobConfig({ history: false, ...overrides, query });
  const hooks: JobHooks = { onLead, shouldStop };

  // Logging and speed settings are global, so jobs run one after another.
  const previous = running;
  let release!: () => void;
  running = new Promise<void>((resolve) => (release = resolve));
  await previous;
  const mode: LogMode = logger.getMode();
  logger.setMode(verbose ? 'normal' : 'silent');
  try {
    if (!config.placesApi || !config.skipEmails) await ensureBrowser(config.chromePath);
    return await runJob(config, hooks);
  } finally {
    logger.setMode(mode);
    release();
  }
}

/**
 * Find businesses on Google Maps.
 * @param query - e.g. "dentists in Jaipur", "gym in [city]" with `cities`, or a Maps place link
 */
export async function scrape(query: string, options: ScrapeOptions = {}): Promise<Business[]> {
  return (await scrapeDetailed(query, options)).leads;
}

export { scoreBusiness } from './enrich/score';
export { formatPhone, emailType, checkDeliverable } from './enrich/contact';
export { exportLeads, renderGroups, type ExportGroup, type OutputFormat } from './exporter/excelExport';
export { ensureBrowser, downloadChrome } from './scraper/browser';
export { buildGrid, geocodeArea } from './scraper/geo';
export { defaultJobConfig } from './types';
export type { Business, JobConfig, LeadFilters, ScorePreset } from './types';
export type { JobResult } from './core/job';
