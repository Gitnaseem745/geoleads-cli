/**
 * Send leads to other tools: any webhook (n8n, Zapier, Make, Google Sheets via
 * Apps Script), HubSpot, Notion and Airtable.
 */

import logger from '../utils/logger';
import type { Business, JobConfig } from '../types';

async function request(url: string, init: RequestInit & { json?: unknown }, what: string): Promise<any> {
  const res = await fetch(url, {
    ...init,
    body: init.json === undefined ? init.body : JSON.stringify(init.json),
    headers: { 'Content-Type': 'application/json', ...(init.headers || {}) },
    signal: AbortSignal.timeout(30000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${what}: HTTP ${res.status} ${text.slice(0, 200)}`);
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    return {};
  }
}

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function requireEnv(name: string, flag: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${flag} needs the ${name} environment variable.`);
  return value;
}

/** POST the leads as JSON, 100 per request. */
export async function sendWebhook(url: string, leads: Business[], query: string): Promise<void> {
  const batches = chunks(leads, 100);
  for (const [i, batch] of batches.entries()) {
    await request(url, {
      method: 'POST',
      json: { source: 'geoleads', query, batch: i + 1, batches: batches.length, count: batch.length, leads: batch },
    }, 'Webhook');
  }
}

function domainOf(website: string): string {
  try {
    return new URL(website).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/** Create HubSpot companies (private app token in HUBSPOT_TOKEN, scope crm.objects.companies.write). */
export async function sendHubSpot(leads: Business[]): Promise<void> {
  const token = requireEnv('HUBSPOT_TOKEN', '--hubspot');
  for (const batch of chunks(leads, 100)) {
    await request('https://api.hubapi.com/crm/v3/objects/companies/batch/create', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      json: {
        inputs: batch.map((b) => ({
          properties: {
            name: b.name,
            phone: b.phoneIntl || b.phone,
            domain: domainOf(b.website),
            website: b.website,
            address: b.address,
            city: b.city,
            industry: undefined,
            description: [b.category, b.score !== undefined ? `GeoLeads score ${b.score}: ${b.scoreReasons}` : '', b.email ? `Email: ${b.email}` : ''].filter(Boolean).join('\n'),
          },
        })),
      },
    }, 'HubSpot');
  }
}

/** Lead fields offered to Notion and Airtable, matched to their columns by name. */
function leadFields(b: Business): Record<string, string | number | undefined> {
  return {
    name: b.name, score: b.score, why: b.scoreReasons, category: b.category, rating: b.rating, reviews: b.reviews,
    phone: b.phoneIntl || b.phone, whatsapp: b.whatsapp, email: b.email, website: b.website, address: b.address,
    city: b.city, keyword: b.keyword, 'google maps': b.mapsUrl, maps: b.mapsUrl, facebook: b.facebook,
    instagram: b.instagram, linkedin: b.linkedin, 'twitter/x': b.twitter, twitter: b.twitter, platform: b.platform,
    'website status': b.websiteStatus, hours: b.hours, 'opening hours': b.hours, message: b.message, status: 'New',
    'lead status': 'New',
  };
}

function notionValue(type: string, value: string | number): unknown {
  const text = String(value);
  switch (type) {
    case 'title': return { title: [{ text: { content: text.slice(0, 2000) } }] };
    case 'rich_text': return { rich_text: [{ text: { content: text.slice(0, 2000) } }] };
    case 'number': return typeof value === 'number' ? { number: value } : undefined;
    case 'url': return /^https?:/.test(text) ? { url: text } : undefined;
    case 'email': return { email: text };
    case 'phone_number': return { phone_number: text };
    case 'select': return { select: { name: text.slice(0, 100).replace(/,/g, ' ') } };
    case 'status': return { status: { name: text } };
    default: return undefined;
  }
}

/**
 * Add pages to a Notion database (integration token in NOTION_TOKEN, database shared
 * with the integration). Database columns are matched by name: Name, Phone, Email ...
 */
export async function sendNotion(databaseId: string, leads: Business[]): Promise<void> {
  const token = requireEnv('NOTION_TOKEN', '--notion');
  const headers = { Authorization: `Bearer ${token}`, 'Notion-Version': '2022-06-28' };
  const db = await request(`https://api.notion.com/v1/databases/${databaseId}`, { method: 'GET', headers }, 'Notion');
  const props = Object.entries(db.properties as Record<string, { type: string }>);
  const titleProp = props.find(([, p]) => p.type === 'title')?.[0];

  for (const b of leads) {
    const fields = leadFields(b);
    const properties: Record<string, unknown> = {};
    for (const [name, prop] of props) {
      const value = prop.type === 'title' ? b.name : fields[name.toLowerCase()];
      if (value === undefined || value === '') continue;
      const formatted = notionValue(prop.type, value);
      if (formatted) properties[name] = formatted;
    }
    if (titleProp && !properties[titleProp]) properties[titleProp] = notionValue('title', b.name);
    await request('https://api.notion.com/v1/pages', {
      method: 'POST',
      headers,
      json: { parent: { database_id: databaseId }, properties },
    }, 'Notion');
    await new Promise((r) => setTimeout(r, 350)); // Notion allows ~3 requests per second
  }
}

/**
 * Add records to an Airtable table ("baseId/tableName", token in AIRTABLE_TOKEN with
 * data.records:write and schema.bases:read). Only columns that exist are filled.
 */
export async function sendAirtable(target: string, leads: Business[]): Promise<void> {
  const token = requireEnv('AIRTABLE_TOKEN', '--airtable');
  const [baseId, ...rest] = target.split('/');
  const table = rest.join('/');
  if (!baseId || !table) throw new Error('--airtable expects "baseId/tableName", e.g. appXXXXXXXX/Leads');
  const headers = { Authorization: `Bearer ${token}` };

  let columns: string[] | null = null;
  try {
    const meta = await request(`https://api.airtable.com/v0/meta/bases/${baseId}/tables`, { method: 'GET', headers }, 'Airtable');
    const found = (meta.tables as { id: string; name: string; fields: { name: string }[] }[]).find((t) => t.name === table || t.id === table);
    columns = found ? found.fields.map((f) => f.name) : null;
  } catch {
    logger.warn('Airtable: could not read the table columns (token needs schema.bases:read). Sending the Name column only.');
  }

  for (const batch of chunks(leads, 10)) {
    const records = batch.map((b) => {
      const fields = leadFields(b);
      const out: Record<string, unknown> = {};
      for (const column of columns ?? ['Name']) {
        const value = fields[column.toLowerCase()];
        if (value !== undefined && value !== '') out[column] = value;
      }
      return { fields: out };
    });
    await request(`https://api.airtable.com/v0/${baseId}/${encodeURIComponent(table)}`, {
      method: 'POST',
      headers,
      json: { records, typecast: true },
    }, 'Airtable');
    await new Promise((r) => setTimeout(r, 250)); // 5 requests per second
  }
}

/** Send to every integration the job asks for. Failures are reported, not thrown. */
export async function sendToIntegrations(config: JobConfig, leads: Business[]): Promise<void> {
  if (!leads.length) return;
  const targets: [string, () => Promise<void>][] = [];
  if (config.webhook) targets.push(['webhook', () => sendWebhook(config.webhook!, leads, config.query)]);
  if (config.hubspot) targets.push(['HubSpot', () => sendHubSpot(leads)]);
  if (config.notion) targets.push(['Notion', () => sendNotion(config.notion!, leads)]);
  if (config.airtable) targets.push(['Airtable', () => sendAirtable(config.airtable!, leads)]);

  for (const [name, send] of targets) {
    try {
      logger.status(`Sending ${leads.length} leads to ${name}...`);
      await send();
      logger.statusDone(`Sent ${leads.length} leads to ${name}`);
    } catch (err) {
      logger.statusFail(`Could not send to ${name}: ${(err as Error).message}`);
    }
  }
}
