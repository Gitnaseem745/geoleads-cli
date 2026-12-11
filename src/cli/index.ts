/**
 * CLI argument parsing using yargs.
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';
import {
  validateQuery, validateLimit, validateOutput, validateAndReadParams, validateAndReadKeywords,
  hasPlaceholder, hasKeywordPlaceholder,
} from '../utils/validators';
import { isMapsPlaceUrl } from '../parser/extractData';
import { SCORE_PRESETS, type JobConfig, type ParsedArgs, type ScorePreset } from '../types';

/** Default options from .geoleadsrc (JSON): --config, then the current folder, then the home folder. */
export function loadRcConfig(explicit?: string): Record<string, unknown> {
  const candidates = explicit
    ? [path.resolve(explicit)]
    : [process.cwd(), os.homedir()].flatMap((dir) => [path.join(dir, '.geoleadsrc'), path.join(dir, '.geoleadsrc.json')]);
  for (const file of candidates) {
    if (!fs.existsSync(file)) {
      if (explicit) throw new Error(`Config file not found: ${file}`);
      continue;
    }
    try {
      return JSON.parse(fs.readFileSync(file, 'utf-8'));
    } catch (err) {
      throw new Error(`Invalid JSON in ${file}: ${(err as Error).message}`);
    }
  }
  return {};
}

function configFlag(args: string[]): string | undefined {
  const i = args.findIndex((a) => a === '--config' || a.startsWith('--config='));
  if (i < 0) return undefined;
  return args[i].includes('=') ? args[i].split('=').slice(1).join('=') : args[i + 1];
}

/**
 * Parse and validate CLI arguments.
 */
export function parseArgs(rawArgs: string[] = hideBin(process.argv)): ParsedArgs {
  let command = 'scrape' as ParsedArgs['command'];
  let stateFile: string | undefined;

  const argv = yargs(rawArgs)
    .scriptName('geoleads')
    .usage('$0 <query> [options]\n\nFree Google Maps scraper: business leads to Excel, CSV or JSON.')
    .command('$0 [query]', 'Find businesses on Google Maps', (y) =>
      y.positional('query', { describe: 'What to search, e.g. "dentists in Jaipur", "[keyword] in [city]", or a Google Maps place link', type: 'string' }),
    )
    .command('resume [state]', 'Continue an interrupted run', (y) =>
      y.positional('state', { describe: 'State file (default: the latest *.geoleads-state.json here)', type: 'string' }),
    (a) => { command = 'resume'; stateFile = a.state as string | undefined; })
    .command('ui', 'Open the local web dashboard', (y) =>
      y.option('port', { type: 'number', default: 4321, describe: 'Port on localhost' })
        .option('open', { type: 'boolean', default: true, describe: 'Open the browser (--no-open to skip)' }),
    () => { command = 'ui'; })
    .command('mcp', 'Run as an MCP server for Claude and other AI assistants', () => {}, () => { command = 'mcp'; })
    .command('init', 'Answer a few questions and get a ready-made command', () => {}, () => { command = 'init'; })
    .command('lists', 'Show the built-in city lists (use with -p @name)', () => {}, () => { command = 'lists'; })

    .option('limit', { alias: 'l', type: 'number', default: 10, describe: 'Leads to keep per search (max 120)', group: 'Search:' })
    .option('output', { alias: 'o', type: 'string', default: 'results.xlsx', describe: 'Output file: .xlsx, .csv or .json', group: 'Search:' })
    .option('params', { alias: 'p', type: 'string', describe: 'Cities file, one per line, or a built-in list like @india-top50. Use [city] in the query.', group: 'Search:' })
    .option('keywords', { alias: 'k', type: 'string', describe: 'Keywords file, one per line. Use [keyword] in the query.', group: 'Search:' })
    .option('grid', { type: 'number', describe: 'Cover the whole area: search a grid of cells this many km wide', group: 'Search:' })
    .option('area', { type: 'string', describe: 'Area for --grid (default: the place in the query)', group: 'Search:' })
    .option('lang', { type: 'string', default: 'en', describe: 'Google Maps language, e.g. en, hi, de, es', group: 'Search:' })
    .option('places-api', { type: 'boolean', default: false, describe: 'Use the official Google Places API (key in GOOGLE_PLACES_API_KEY)', group: 'Search:' })
    .option('resume', { type: 'boolean', default: false, describe: 'Continue the unfinished run that wrote this output file', group: 'Search:' })

    .option('website', { type: 'boolean', describe: '--website: only with a website; --no-website: only without one', group: 'Filters:' })
    .option('has-phone', { type: 'boolean', describe: 'Only businesses with a phone number', group: 'Filters:' })
    .option('has-email', { type: 'boolean', describe: 'Only businesses with an email (needs website visits)', group: 'Filters:' })
    .option('min-rating', { type: 'number', describe: 'Minimum Google rating, e.g. 4', group: 'Filters:' })
    .option('min-reviews', { type: 'number', describe: 'Minimum number of reviews', group: 'Filters:' })
    .option('include-closed', { type: 'boolean', default: false, describe: 'Keep permanently closed businesses', group: 'Filters:' })
    .option('new-only', { type: 'boolean', default: false, describe: 'Only businesses not found by earlier runs', group: 'Filters:' })
    .option('dnc', { type: 'string', describe: 'Do-not-contact list (phones, emails, domains or names). Default: ~/.geoleads/do-not-contact.txt', group: 'Filters:' })
    .option('exclude-personal-emails', { type: 'boolean', default: false, describe: 'Keep role addresses only (info@, sales@ ...)', group: 'Filters:' })

    .option('score', { type: 'string', choices: SCORE_PRESETS, default: 'general', describe: 'Lead scoring for what you sell', group: 'Leads:' })
    .option('sort', { type: 'string', choices: ['score', 'maps'], default: 'score', describe: 'Order: best score first, or Google Maps order', group: 'Leads:' })
    .option('message', { type: 'string', describe: 'Message template, e.g. "Hi {name}, I saw your {category}..."', group: 'Leads:' })
    .option('country', { type: 'string', describe: 'Default country for phone numbers, e.g. IN, US', group: 'Leads:' })
    .option('skip-emails', { alias: 'skip-website', type: 'boolean', default: false, describe: 'Do not visit websites (much faster; no emails, socials or audit)', group: 'Leads:' })
    .option('verify-emails', { type: 'boolean', default: true, describe: 'Check email domains accept mail (--no-verify-emails to skip)', group: 'Leads:' })
    .option('ignore-robots', { type: 'boolean', default: false, describe: 'Visit website pages even when robots.txt disallows it', group: 'Leads:' })
    .option('history', { type: 'boolean', default: true, describe: 'Remember found businesses for --new-only (--no-history to skip)', group: 'Leads:' })

    .option('webhook', { type: 'string', describe: 'POST the leads as JSON to this URL (n8n, Zapier, Make, Sheets)', group: 'Send to:' })
    .option('hubspot', { type: 'boolean', default: false, describe: 'Create HubSpot companies (token in HUBSPOT_TOKEN)', group: 'Send to:' })
    .option('notion', { type: 'string', describe: 'Notion database ID (token in NOTION_TOKEN)', group: 'Send to:' })
    .option('airtable', { type: 'string', describe: '"baseId/tableName" (token in AIRTABLE_TOKEN)', group: 'Send to:' })

    .option('concurrency', { alias: 'c', type: 'number', default: 1, describe: 'Browsers in parallel (max 10)', group: 'Run:' })
    .option('fast', { type: 'boolean', default: false, describe: 'Shorter delays (higher risk of being slowed down)', group: 'Run:' })
    .option('headful', { type: 'boolean', default: false, describe: 'Show the browser window', group: 'Run:' })
    .option('chrome-path', { type: 'string', describe: 'Path to Chrome, Edge, Brave or Chromium', group: 'Run:' })
    .option('install-browser', { type: 'boolean', describe: 'Download (or repair) Chrome, then exit', group: 'Run:' })
    .option('quiet', { alias: 'q', type: 'boolean', default: false, describe: 'Only warnings, errors and the output path', group: 'Run:' })
    .option('json-logs', { type: 'boolean', default: false, describe: 'Logs as JSON lines (for scripts)', group: 'Run:' })
    .option('update-check', { type: 'boolean', default: true, describe: 'Tell me when a new version exists (--no-update-check)', group: 'Run:' })
    .option('config', { type: 'string', describe: 'Defaults file (JSON). Default: .geoleadsrc here or in your home folder', group: 'Run:' })
    .config(loadRcConfig(configFlag(rawArgs)))

    .example('$0 "dentists in Jaipur" -l 20', 'Basic search')
    .example('$0 "cafes in Pune" --no-website --score web-design', 'Businesses without a website, best first')
    .example('$0 "gym in [city]" -p @india-top50 -c 3 --skip-emails -o gyms.csv', 'Fifty cities, three browsers')
    .example('$0 "[keyword] in [city]" -k keywords.txt -p cities.txt -o leads.xlsx', 'Every keyword in every city')
    .example('$0 "restaurants in Delhi" --grid 3 -l 120', 'Cover the whole city')
    .example('$0 resume', 'Continue an interrupted run')
    .example('$0 ui', 'Web dashboard')
    .epilogue('Keys while running: p = pause/resume, Ctrl+C = save and stop.\nDocs: https://github.com/Gitnaseem745/geoleads-cli')
    .help('h')
    .alias('h', 'help')
    .alias('v', 'version')
    .wrap(Math.min(110, process.stdout.columns || 100))
    .strict()
    .parseSync() as Record<string, any>;

  if (argv.installBrowser) return { command: 'install-browser' };
  if (command === 'resume') return { command, stateFile };
  if (command === 'ui') return { command, port: argv.port, open: argv.open };
  if (command === 'mcp' || command === 'init' || command === 'lists') return { command };

  if (!argv.query) throw new Error('Please give a search query, e.g.: geoleads "dentists in Jaipur"  (or run: geoleads init)');
  return {
    command: 'scrape',
    job: buildJobConfig(argv),
    logMode: argv.jsonLogs ? 'json' : argv.quiet ? 'quiet' : 'normal',
    updateCheck: argv.updateCheck !== false && !process.env.CI && !process.env.NO_UPDATE_NOTIFIER,
  };
}

/** Validate parsed options and turn them into a job. */
export function buildJobConfig(argv: Record<string, any>): JobConfig {
  const query = validateQuery(argv.query);
  const limit = validateLimit(argv.limit);
  const output = validateOutput(argv.output);

  let concurrency = parseInt(String(argv.concurrency), 10) || 1;
  if (concurrency < 1) concurrency = 1;
  if (concurrency > 10) concurrency = 10;

  const keywords = argv.keywords ? validateAndReadKeywords(argv.keywords) : [];
  const cities = argv.params ? validateAndReadParams(argv.params) : [];

  if (keywords.length && !hasKeywordPlaceholder(query)) {
    throw new Error('When using --keywords, the query must contain [keyword].\nExample: geoleads "[keyword] in [city]" -k keywords.txt -p cities.txt');
  }
  if (cities.length && !hasPlaceholder(query)) {
    throw new Error('When using --params, the query must contain [city].\nExample: geoleads "gym in [city]" -p cities.txt');
  }
  if (!keywords.length && hasKeywordPlaceholder(query)) throw new Error('The query contains [keyword]: add a keywords file with -k.');
  if (!cities.length && hasPlaceholder(query)) throw new Error('The query contains [city]: add a cities file with -p (or a built-in list, e.g. -p @india-top50).');
  if (argv.grid !== undefined && !(argv.grid > 0)) throw new Error('--grid needs a cell size in km, e.g. --grid 2');
  if ((argv.grid || keywords.length || cities.length) && isMapsPlaceUrl(query)) throw new Error('A place link cannot be combined with --grid, -k or -p.');
  if (argv.hasEmail && argv.skipEmails) throw new Error('--has-email needs website visits; remove --skip-emails.');
  if (argv.country && !/^[a-z]{2}$/i.test(argv.country)) throw new Error('--country expects a two-letter code, e.g. IN or US.');

  return {
    query,
    limit,
    output,
    headful: !!argv.headful,
    cities,
    keywords,
    concurrency,
    fast: !!argv.fast,
    skipEmails: !!argv.skipEmails,
    chromePath: argv.chromePath,
    lang: argv.lang || 'en',
    country: argv.country?.toUpperCase(),
    grid: argv.grid,
    area: argv.area,
    placesApi: !!argv.placesApi,
    score: (argv.score || 'general') as ScorePreset,
    sort: argv.sort === 'maps' ? 'maps' : 'score',
    filters: {
      website: argv.website,
      hasPhone: argv.hasPhone,
      hasEmail: argv.hasEmail,
      minRating: argv.minRating,
      minReviews: argv.minReviews,
      includeClosed: !!argv.includeClosed,
    },
    excludePersonalEmails: !!argv.excludePersonalEmails,
    dnc: argv.dnc,
    newOnly: !!argv.newOnly,
    history: argv.history !== false,
    messageTemplate: argv.message,
    verifyEmails: argv.verifyEmails !== false,
    respectRobots: !argv.ignoreRobots,
    webhook: argv.webhook,
    hubspot: !!argv.hubspot,
    notion: argv.notion,
    airtable: argv.airtable,
    resume: !!argv.resume,
  };
}
