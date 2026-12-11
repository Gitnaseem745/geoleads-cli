/**
 * The scraping engine shared by the CLI, the dashboard, the MCP server and the
 * library.
 *
 * A job is a list of searches (tasks): one per keyword × city, or one per grid
 * cell. Workers (one browser each) take tasks from a queue. Each listing goes
 * through the same pipeline:
 *
 *   details → dedupe → history → filters → do-not-contact → phone cleaning
 *   → (saved) → website visit + audit → email checks → score → message
 *
 * Results are saved continuously, together with a state file for resume.
 */

import fs from 'fs';
import type { Browser } from 'puppeteer-core';
import type { Business, JobConfig } from '../types';
import { launchBrowser } from '../scraper/browser';
import { MapsSession, BlockedError, type SearchTarget } from '../scraper/mapsScraper';
import { visitWebsite } from '../scraper/website';
import { searchPlacesApi } from '../scraper/placesApi';
import { geocodeArea, buildGrid, splitQuery, countryAt, type Bounds } from '../scraper/geo';
import { dedupeKey, deduplicateBusinesses, isMapsPlaceUrl, parseMapsUrl, socialNetworkOf } from '../parser/extractData';
import { isSocialMediaUrl } from '../utils/validators';
import { checkDeliverable, countryFromAddress, emailType, formatPhone, pickPrimaryEmail } from '../enrich/contact';
import { DoNotContact, rejectAfterVisit, rejectBeforeVisit, renderTemplate } from '../enrich/filters';
import { scoreBusiness } from '../enrich/score';
import { writeGroups, type ExportGroup } from '../exporter/excelExport';
import { sendToIntegrations } from '../integrations';
import { AutoSaver, isStopping } from '../utils/autosave';
import { setSpeed, slowDown, sleep } from '../utils/delay';
import logger from '../utils/logger';
import { Eta, waitIfPaused } from './control';
import { LeadHistory, readState, stateFileFor, writeState, type JobState } from './store';

export interface JobHooks {
  /** A lead was found and fully enriched */
  onLead?: (lead: Business) => void;
  /** A search finished */
  onProgress?: (p: { done: number; total: number; leads: number }) => void;
  /** Return true to stop the job (results so far are kept) */
  shouldStop?: () => boolean;
}

export interface JobResult {
  leads: Business[];
  groups: ExportGroup[];
  files: string[];
  stats: { searches: number; leads: number; duplicates: number; filtered: number; seenBefore: number; doNotContact: number; elapsedMs: number };
  /** Ended early: stopped, or Google kept blocking */
  incomplete: boolean;
}

export interface Task {
  key: string;
  keyword: string;
  city: string;
  /** Output file group (keyword in multi-keyword mode) and sheet (city) */
  group: string;
  sheet: string;
  /** The full query, for the Excel and logs */
  query: string;
  target: SearchTarget;
  bounds?: Bounds;
}

/** Turn the job into searches: keyword × city, split into grid cells when asked. */
export async function buildTasks(config: JobConfig): Promise<Task[]> {
  if (isMapsPlaceUrl(config.query)) {
    return [{ key: 'place', keyword: '', city: '', group: '', sheet: 'Results', query: config.query, target: { query: config.query, placeUrl: config.query } }];
  }

  const multi = config.keywords.length > 0;
  const keywords = multi ? config.keywords : [''];
  const cities = config.cities.length ? config.cities : [''];
  const bounds = new Map<string, Bounds>();
  const tasks: Task[] = [];

  for (const keyword of keywords) {
    for (const city of cities) {
      const query = config.query.replace(/\[keyword\]/gi, keyword).replace(/\[city\]/gi, city).replace(/\s+/g, ' ').trim();
      const base = { keyword, city, group: multi ? keyword : '', sheet: city || 'Results', query };
      const key = `${keyword}|${city}`;

      if (!config.grid) {
        tasks.push({ ...base, key, target: { query } });
        continue;
      }

      const split = splitQuery(query);
      const area = config.area || city || split?.area;
      if (!area) throw new Error('Grid search needs an area: write the query as "cafes in Pune", or add --area "Pune".');
      const what = split && (!config.area || split.area === area) ? split.keyword : query;
      if (!bounds.has(area)) {
        logger.status(`Looking up the area "${area}"...`);
        bounds.set(area, await geocodeArea(area));
      }
      const cells = buildGrid(bounds.get(area)!, config.grid);
      cells.forEach((cell, i) => {
        tasks.push({ ...base, key: `${key}|${i}`, target: { query: what, cell }, bounds: cell.bounds });
      });
      logger.info(`Grid: "${area}" split into ${cells.length} cells of ${config.grid} km.`);
    }
  }
  return tasks;
}

/** Leads grouped for export: one group per keyword, one sheet per city. */
function assemble(tasks: Task[], results: Record<string, Business[]>, config: JobConfig, inProgress: Set<string>): ExportGroup[] {
  const groups = new Map<string, ExportGroup>();
  for (const task of tasks) {
    const leads = results[task.key];
    if (!leads) continue;
    let group = groups.get(task.group);
    if (!group) {
      group = { keyword: task.group, sheets: new Map(), summary: config.keywords.length > 0 || config.cities.length > 1, inProgress: new Set() };
      groups.set(task.group, group);
    }
    group.sheets.set(task.sheet, [...(group.sheets.get(task.sheet) || []), ...leads]);
    if (inProgress.has(task.key)) group.inProgress!.add(task.sheet);
  }
  for (const group of groups.values()) {
    for (const [sheet, leads] of group.sheets) {
      const unique = deduplicateBusinesses(leads);
      if (config.sort === 'score') unique.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
      group.sheets.set(sheet, unique);
    }
  }
  return [...groups.values()];
}

export async function runJob(config: JobConfig, hooks: JobHooks = {}): Promise<JobResult> {
  const started = Date.now();
  if (config.fast) setSpeed(0.25);

  const tasks = await buildTasks(config);
  const statePath = config.output ? stateFileFor(config.output) : '';
  let state: JobState = {
    version: 1, config, createdAt: new Date().toISOString(), updatedAt: '', done: [], results: {}, visited: {},
  };

  if (statePath) {
    const previous = readState(statePath);
    if (config.resume) {
      if (!previous) throw new Error(`Nothing to resume: ${statePath} not found.`);
      if (previous.config.query !== config.query) throw new Error(`The unfinished run in ${statePath} is for "${previous.config.query}", not "${config.query}".`);
      state = { ...previous, config };
      const kept = Object.values(state.results).reduce((n, r) => n + r.length, 0);
      logger.info(`Resuming: ${state.done.length}/${tasks.length} searches finished, ${kept} leads so far.`);
    } else if (previous) {
      logger.warn(`An unfinished run exists for this output. Starting over; to continue it instead, run: geoleads resume "${statePath}"`);
    }
  }

  const history = config.history || config.newOnly ? LeadHistory.load() : null;
  if (config.newOnly) logger.info(`New-only mode: skipping ${history!.size} businesses found in earlier runs.`);
  const dnc = DoNotContact.load(config.dnc);
  if (dnc) logger.info(`Do-not-contact list: ${dnc.size} entries.`);

  const done = new Set(state.done);
  const inProgress = new Set<string>();
  const stats = { duplicates: 0, filtered: 0, seenBefore: 0, doNotContact: 0 };
  /** Leads already kept, per output sheet, to skip duplicates across searches */
  const keptKeys = new Map<string, Set<string>>();
  for (const task of tasks) {
    const sheetKey = `${task.group}|${task.sheet}`;
    if (!keptKeys.has(sheetKey)) keptKeys.set(sheetKey, new Set());
    for (const lead of state.results[task.key] || []) keptKeys.get(sheetKey)!.add(dedupeKey(lead));
  }

  let lastFiles: string[] = [];
  const saver = new AutoSaver(async () => {
    const groups = assemble(tasks, state.results, config, inProgress);
    // A resumed run continues its own file: no backup of it
    if (config.output) lastFiles = await writeGroups(groups, config.output, !config.resume);
    if (statePath) {
      state.done = [...done];
      await writeState(statePath, state);
    }
    await history?.save();
    return lastFiles.join(', ');
  });

  let blocks = 0;
  let gaveUp = false;
  const stopRequested = () => isStopping() || gaveUp || !!hooks.shouldStop?.();
  const queue = tasks.filter((t) => !done.has(t.key));
  const multiTask = tasks.length > 1;
  const taskEta = new Eta(queue.length);
  let finishedThisRun = 0;
  const totalLeads = () => Object.values(state.results).reduce((n, r) => n + r.length, 0);

  /** Run every step of the pipeline for one listing. */
  async function processLead(lead: Business, task: Task, browser: Browser | undefined, log: (m: string) => void): Promise<boolean> {
    const results = (state.results[task.key] ||= []);
    Object.assign(lead, { keyword: task.keyword, city: task.city, query: task.query });

    const key = dedupeKey(lead);
    const sheetKeys = keptKeys.get(`${task.group}|${task.sheet}`)!;
    if (sheetKeys.has(key)) {
      stats.duplicates++;
      return false;
    }
    if (config.newOnly && history!.seenBefore(key)) {
      stats.seenBefore++;
      return false;
    }
    const rejected = rejectBeforeVisit(lead, config.filters);
    if (rejected) {
      stats.filtered++;
      return false;
    }

    // A social profile listed as the website is not a website
    if (lead.website && isSocialMediaUrl(lead.website)) {
      const network = socialNetworkOf(lead.website);
      if (network) lead[network] = lead.website;
      lead.website = '';
    }
    let country = config.country;
    if (!country && lead.phone && !countryFromAddress(lead.address) && lead.latitude !== undefined && lead.longitude !== undefined) {
      country = await countryAt(lead.latitude, lead.longitude);
    }
    Object.assign(lead, formatPhone(lead.phone, lead.address, country));
    if (dnc?.matches(lead)) {
      stats.doNotContact++;
      return false;
    }

    // Record it now, so it is saved even if the run stops during the website visit
    sheetKeys.add(key);
    results.push(lead);
    lead.score = scoreBusiness(lead, config.score).score;
    saver.markDirty();

    if (lead.website && !config.skipEmails && browser) {
      const site = await visitWebsite(browser, lead.website, { respectRobots: config.respectRobots, lang: config.lang });
      const emails = config.excludePersonalEmails ? site.emails.filter((e) => emailType(e) === 'role') : site.emails;
      Object.assign(lead, {
        emails,
        email: pickPrimaryEmail(emails),
        https: site.https,
        mobileFriendly: site.mobileFriendly,
        platform: site.platform,
        websiteStatus: site.websiteStatus,
        facebook: lead.facebook || site.facebook,
        instagram: lead.instagram || site.instagram,
        twitter: lead.twitter || site.twitter,
        linkedin: lead.linkedin || site.linkedin,
      });
      lead.emailType = emailType(lead.email);
      if (lead.email && config.verifyEmails) lead.emailDeliverable = await checkDeliverable(lead.email);
    }

    if (rejectAfterVisit(lead, config.filters) || dnc?.matches(lead)) {
      if (dnc?.matches(lead)) stats.doNotContact++;
      else stats.filtered++;
      results.splice(results.indexOf(lead), 1);
      sheetKeys.delete(key);
      saver.markDirty();
      return false;
    }

    const { score, reasons } = scoreBusiness(lead, config.score);
    lead.score = score;
    lead.scoreReasons = reasons;
    if (config.messageTemplate) lead.message = renderTemplate(config.messageTemplate, lead);
    history?.add(key);
    saver.markDirty();
    hooks.onLead?.(lead);
    log(lead.name);
    return true;
  }

  async function runTask(task: Task, getBrowser: () => Promise<Browser>, session: () => Promise<MapsSession>, alive: () => boolean): Promise<void> {
    const prefix = config.concurrency > 1 && multiTask ? `[${[task.keyword, task.city].filter(Boolean).join(' / ') || task.key}] ` : '';
    const results = (state.results[task.key] ||= []);
    const visited = new Set(state.visited[task.key] || []);
    state.visited[task.key] = [...visited];
    const leadEta = new Eta(config.limit);
    const log = (name: string) => {
      const eta = multiTask ? '' : leadEta.remaining(results.length);
      logger.progress(Math.min(results.length, config.limit), config.limit, `${prefix}${name}${eta ? `  ${eta}` : ''}`);
    };

    inProgress.add(task.key);
    try {
      if (config.placesApi) {
        logger.info(`${prefix}Places API search: "${task.target.query}"`);
        const places = await searchPlacesApi(task.target.query, Math.min(60, config.limit * 2), { lang: config.lang, bounds: task.bounds });
        const browser = config.skipEmails ? undefined : await getBrowser();
        for (const place of places) {
          if (results.length >= config.limit || stopRequested()) break;
          await waitIfPaused();
          await processLead(place, task, browser, log);
        }
      } else {
        logger.info(`${prefix}Searching Maps: "${task.target.query}"${task.target.cell ? ` (cell ${task.key.split('|').pop()})` : ''}`);
        const maps = await session();
        const feed = await maps.search(task.target);
        while (results.length < config.limit && !stopRequested()) {
          await waitIfPaused();
          const url = await feed.next();
          if (!url) break;
          const id = parseMapsUrl(url).cid || url.split('?')[0];
          if (visited.has(id)) continue;
          visited.add(id);
          state.visited[task.key].push(id);
          if (parseMapsUrl(url).cid && keptKeys.get(`${task.group}|${task.sheet}`)!.has(`cid:${parseMapsUrl(url).cid}`)) {
            stats.duplicates++;
            continue;
          }
          let lead: Business;
          try {
            lead = await maps.place(url);
          } catch (err) {
            if (err instanceof BlockedError || !alive()) throw err;
            logger.warn(`${prefix}Skipped one listing: ${(err as Error).message.split('\n')[0].slice(0, 120)}`);
            await maps.resetDetailPage();
            continue;
          }
          if (!lead.name) continue;
          await processLead(lead, task, await getBrowser(), log);
        }
      }
    } finally {
      leadEta.dispose();
      inProgress.delete(task.key);
    }

    if (stopRequested()) return;
    done.add(task.key);
    finishedThisRun++;
    saver.markDirty();
    if (multiTask) {
      logger.success(`${prefix}${results.length} leads — "${task.query}"`);
      const eta = taskEta.remaining(finishedThisRun);
      logger.progress(done.size, tasks.length, `${done.size}/${tasks.length} searches done${eta ? `  ${eta}` : ''}`);
    }
    hooks.onProgress?.({ done: done.size, total: tasks.length, leads: totalLeads() });
  }

  async function worker(id: number): Promise<void> {
    let browser: Browser | undefined;
    let maps: MapsSession | undefined;
    const getBrowser = async () => {
      if (!browser || !browser.connected) {
        const width = 1280 + Math.floor(Math.random() * 200);
        const height = 800 + Math.floor(Math.random() * 100);
        browser = await launchBrowser({ headful: config.headful, width, height });
        maps = undefined;
      }
      return browser;
    };
    const session = async () => {
      const b = await getBrowser();
      if (!maps) maps = new MapsSession(b, config.lang);
      return maps;
    };

    try {
      while (queue.length && !stopRequested()) {
        const task = queue.shift()!;
        try {
          await runTask(task, getBrowser, session, () => !!browser?.connected);
          blocks = 0;
        } catch (err) {
          if (err instanceof BlockedError) {
            blocks++;
            if (blocks >= 3) {
              gaveUp = true;
              logger.error('Google keeps blocking requests. Stopping; results so far are saved. Try again later, use a lower --concurrency, or --places-api.');
              break;
            }
            const factor = slowDown();
            const waitMs = 60_000 * blocks;
            logger.warn(`Google asked to slow down. Pausing ${waitMs / 1000}s, then continuing ${factor}x slower.`);
            queue.unshift(task);
            await browser?.close().catch(() => {});
            browser = undefined;
            await sleep(waitMs);
            continue;
          }
          if (stopRequested()) break;
          logger.warn(`Search "${task.query}" failed: ${(err as Error).message.split('\n')[0]}`);
          if (browser && !browser.connected) browser = undefined;
        }
      }
    } finally {
      await maps?.close();
      await browser?.close().catch(() => {});
      if (id === 0 && !isStopping()) logger.debug('Browsers closed.');
    }
  }

  const workerCount = Math.max(1, Math.min(config.concurrency, queue.length));
  if (workerCount > 1) logger.info(`Running ${workerCount} browsers in parallel...`);
  await Promise.all(Array.from({ length: workerCount }, (_, i) => worker(i)));
  taskEta.dispose();

  // The exit handler is saving and will end the process; don't race it.
  if (isStopping()) await new Promise<never>(() => {});

  const incomplete = done.size < tasks.length;
  const groups = assemble(tasks, state.results, config, inProgress);
  if (config.output || history) await saver.finish();
  saver.dispose();
  if (statePath && !incomplete) fs.rmSync(statePath, { force: true });

  const leads = groups.flatMap((g) => [...g.sheets.values()].flat());
  if (!incomplete) await sendToIntegrations(config, leads);

  return {
    leads,
    groups,
    files: lastFiles,
    incomplete,
    stats: { searches: tasks.length, leads: leads.length, ...stats, elapsedMs: Date.now() - started },
  };
}
