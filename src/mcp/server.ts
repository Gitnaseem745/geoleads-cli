/**
 * MCP server (Model Context Protocol) over stdio, so Claude and other AI
 * assistants can search Google Maps with GeoLeads:
 *
 *   { "mcpServers": { "geoleads": { "command": "npx", "args": ["-y", "geoleads", "mcp"] } } }
 *
 * stdout carries only JSON-RPC messages; logs go nowhere (silent mode).
 */

import readline from 'readline';
import { scrapeDetailed } from '../lib';
import logger from '../utils/logger';
import { SCORE_PRESETS, type Business, type ScorePreset } from '../types';

const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];

const SEARCH_TOOL = {
  name: 'search_google_maps',
  title: 'Search Google Maps for businesses',
  description:
    'Find local businesses on Google Maps and return leads: name, category, rating, reviews, phone (with WhatsApp link), ' +
    'website, address, coordinates, opening hours, and a lead score with reasons. Optionally visits websites to find emails, ' +
    'social profiles and website problems (no HTTPS, not mobile-friendly, broken). Takes about 5 seconds per business, ' +
    'or 10-20 seconds with find_emails.',
  inputSchema: {
    type: 'object',
    properties: {
      query: { type: 'string', description: 'What and where, e.g. "dentists in Jaipur". Use [city] together with "cities".' },
      cities: { type: 'array', items: { type: 'string' }, description: 'Search each city; the query must contain [city]' },
      limit: { type: 'integer', minimum: 1, maximum: 60, default: 10, description: 'Businesses per search' },
      find_emails: { type: 'boolean', default: false, description: 'Visit websites for emails, social profiles and an audit (slower)' },
      website: { type: 'string', enum: ['any', 'with', 'without'], default: 'any', description: 'Only businesses with / without a website' },
      min_rating: { type: 'number', minimum: 0, maximum: 5, description: 'Minimum Google rating' },
      min_reviews: { type: 'integer', minimum: 0, description: 'Minimum number of reviews' },
      score: { type: 'string', enum: SCORE_PRESETS, default: 'general', description: 'Rank leads for: general, web-design, seo, social-media' },
      language: { type: 'string', default: 'en', description: 'Google Maps language code' },
    },
    required: ['query'],
  },
};

const PLACE_TOOL = {
  name: 'get_place_details',
  title: 'Get details of one Google Maps place',
  description: 'Details of a single business from its Google Maps link (google.com/maps/place/... or maps.app.goo.gl/...).',
  inputSchema: {
    type: 'object',
    properties: {
      url: { type: 'string', description: 'Google Maps place link' },
      find_emails: { type: 'boolean', default: true, description: 'Also visit the website for emails and an audit' },
    },
    required: ['url'],
  },
};

/** The fields worth showing an assistant (no empty values). */
function compact(lead: Business): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(lead)) {
    if (value === '' || value === undefined || (Array.isArray(value) && !value.length)) continue;
    if (['keyword', 'query', 'scrapedAt', 'cid'].includes(key)) continue;
    out[key] = value;
  }
  return out;
}

async function callTool(name: string, args: Record<string, any>): Promise<{ content: { type: 'text'; text: string }[]; structuredContent?: unknown; isError?: boolean }> {
  let query: string;
  let options: Parameters<typeof scrapeDetailed>[1];

  if (name === SEARCH_TOOL.name) {
    if (!args.query || typeof args.query !== 'string') throw new Error('"query" is required');
    const cities: string[] = Array.isArray(args.cities) ? args.cities.map(String) : [];
    query = args.query;
    if (cities.length && !/\[city\]/i.test(query)) query = `${query} in [city]`;
    options = {
      cities,
      limit: Math.max(1, Math.min(60, parseInt(args.limit, 10) || 10)),
      skipEmails: !args.find_emails,
      lang: args.language || 'en',
      score: (SCORE_PRESETS.includes(args.score) ? args.score : 'general') as ScorePreset,
      filters: {
        website: args.website === 'with' ? true : args.website === 'without' ? false : undefined,
        minRating: typeof args.min_rating === 'number' ? args.min_rating : undefined,
        minReviews: typeof args.min_reviews === 'number' ? args.min_reviews : undefined,
      },
      concurrency: Math.min(3, cities.length || 1),
    };
  } else if (name === PLACE_TOOL.name) {
    if (!args.url || typeof args.url !== 'string') throw new Error('"url" is required');
    query = args.url;
    options = { limit: 1, skipEmails: args.find_emails === false, filters: { includeClosed: true } };
  } else {
    throw new Error(`Unknown tool: ${name}`);
  }

  const result = await scrapeDetailed(query, options);
  const leads = result.leads.map(compact);
  const summary = `${leads.length} business${leads.length === 1 ? '' : 'es'} found for "${query}"${result.incomplete ? ' (incomplete: Google slowed the requests down)' : ''}.`;
  return {
    content: [{ type: 'text', text: `${summary}\n\n${JSON.stringify(leads, null, 2)}` }],
    structuredContent: { count: leads.length, leads },
  };
}

export async function runMcpServer(version: string): Promise<void> {
  logger.setMode('silent', process.stderr);
  let queue: Promise<void> = Promise.resolve();

  const send = (message: unknown) => process.stdout.write(JSON.stringify(message) + '\n');
  const reply = (id: unknown, result: unknown) => send({ jsonrpc: '2.0', id, result });
  const fail = (id: unknown, code: number, message: string) => send({ jsonrpc: '2.0', id, error: { code, message } });

  const rl = readline.createInterface({ input: process.stdin });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let msg: { id?: unknown; method?: string; params?: any };
    try {
      msg = JSON.parse(line);
    } catch {
      fail(null, -32700, 'Parse error');
      return;
    }
    const { id, method, params } = msg;
    const isRequest = id !== undefined && id !== null;

    switch (method) {
      case 'initialize': {
        const requested = params?.protocolVersion;
        reply(id, {
          protocolVersion: PROTOCOL_VERSIONS.includes(requested) ? requested : PROTOCOL_VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'geoleads', title: 'GeoLeads — Google Maps leads', version },
          instructions: 'Use search_google_maps to find local businesses (leads) on Google Maps. Results include phone, website, rating and a lead score. Set find_emails only when emails are needed: it is slower.',
        });
        return;
      }
      case 'ping':
        reply(id, {});
        return;
      case 'tools/list':
        reply(id, { tools: [SEARCH_TOOL, PLACE_TOOL] });
        return;
      case 'tools/call':
        // One browser job at a time
        queue = queue.then(async () => {
          try {
            reply(id, await callTool(params?.name, params?.arguments || {}));
          } catch (err) {
            reply(id, { content: [{ type: 'text', text: `Error: ${(err as Error).message}` }], isError: true });
          }
        });
        return;
      default:
        if (isRequest) fail(id, -32601, `Method not found: ${method}`);
    }
  });

  await new Promise<void>((resolve) => rl.on('close', resolve));
  await queue;
  process.exit(0);
}
