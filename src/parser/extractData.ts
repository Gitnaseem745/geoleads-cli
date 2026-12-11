/**
 * Data extraction and parsing utilities.
 */

import * as cheerio from 'cheerio';
import type { Business } from '../types';

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const ASSET_EXT = /\.(png|jpe?g|gif|svg|webp|avif|ico|css|js)$/i;
const JUNK_DOMAINS = ['example.com', 'sentry.io', 'wixpress.com', 'schema.org', 'domain.com', 'email.com', 'yourdomain.com', 'sentry-next.wixpress.com'];

/**
 * Extract email addresses from HTML content.
 */
export function extractEmails(html: string): string[] {
  if (!html) return [];

  const $ = cheerio.load(html);
  const mailto: string[] = [];
  $('a[href^="mailto:"]').each((_: number, el: any) => {
    const email = decodeURIComponent(($(el).attr('href') || '').replace(/^mailto:/i, '').split('?')[0]).trim();
    if (email) mailto.push(email);
  });

  // Remove script and style tags to reduce false positives
  $('script, style, noscript').remove();
  const found = $.text().match(EMAIL_RE) || [];

  const unique = new Map<string, string>();
  for (const raw of [...mailto, ...found]) {
    const email = raw.replace(/^[._-]+|[._-]+$/g, '');
    const lower = email.toLowerCase();
    if (ASSET_EXT.test(lower)) continue;
    const domain = lower.split('@')[1] || '';
    if (JUNK_DOMAINS.some((d) => domain === d || domain.endsWith('.' + d))) continue;
    if (/^[0-9a-f]{16,}@/.test(lower)) continue; // tracking IDs
    if (!unique.has(lower)) unique.set(lower, email);
  }
  return [...unique.values()];
}

/** Social networks recognised on websites, by hostname. */
const SOCIAL_HOSTS: Record<'facebook' | 'instagram' | 'twitter' | 'linkedin', string[]> = {
  facebook: ['facebook.com', 'fb.com', 'fb.me'],
  instagram: ['instagram.com'],
  twitter: ['twitter.com', 'x.com'],
  linkedin: ['linkedin.com'],
};

/** Paths that are not a profile (share buttons, the site root, ...). */
const NON_PROFILE = /^\/?(sharer|share|intent|home|login|dialog|plugins|tr|policies|legal|help|privacy|hashtag|search)?(\.php)?\/?$/i;

/** Which social network a URL is a profile on, if any. */
export function socialNetworkOf(url: string): keyof typeof SOCIAL_HOSTS | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase().replace(/^(www|m|mobile|web|[a-z]{2})\./, '');
  for (const [network, hosts] of Object.entries(SOCIAL_HOSTS) as [keyof typeof SOCIAL_HOSTS, string[]][]) {
    if (!hosts.some((h) => host === h || host.endsWith('.' + h))) continue;
    if (NON_PROFILE.test(parsed.pathname) || /\/(sharer|share|intent)\b/i.test(parsed.pathname)) return null;
    return network;
  }
  return null;
}

/**
 * Extract social media profile links from HTML content.
 */
export function extractSocialLinks(html: string): Partial<Business> {
  const social: Partial<Business> = {};
  if (!html) return social;

  const $ = cheerio.load(html);
  $('a[href]').each((_: number, el: any) => {
    const href = ($(el).attr('href') || '').trim();
    const network = socialNetworkOf(href);
    if (network && !social[network]) social[network] = href;
  });

  return social;
}

/**
 * Key identifying the same place: Google's ID when known, else name + address.
 * Chains have many branches with the same name, so the name alone is not enough.
 */
export function dedupeKey(biz: Pick<Business, 'name' | 'address' | 'cid' | 'placeId'>): string {
  if (biz.cid) return `cid:${biz.cid}`;
  if (biz.placeId) return `pid:${biz.placeId}`;
  const norm = (s: string) => (s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return `na:${norm(biz.name)}|${norm(biz.address)}`;
}

/**
 * Deduplicate business entries (see dedupeKey).
 */
export function deduplicateBusinesses(businesses: Business[]): Business[] {
  const seen = new Set<string>();
  const result: Business[] = [];

  for (const biz of businesses) {
    if (!biz.name) continue;
    const key = dedupeKey(biz);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(biz);
  }

  return result;
}

/** IDs and coordinates encoded in a Google Maps place URL. */
export function parseMapsUrl(url: string): { cid: string; placeId: string; latitude?: number; longitude?: number } {
  const decoded = decodeURIComponent(url);
  const cid = decoded.match(/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i)?.[1] || '';
  const placeId = decoded.match(/!19s(ChIJ[\w-]+)/)?.[1] || '';
  const lat = decoded.match(/!3d(-?\d+\.\d+)/)?.[1];
  const lng = decoded.match(/!4d(-?\d+\.\d+)/)?.[1];
  return {
    cid,
    placeId,
    latitude: lat ? parseFloat(lat) : undefined,
    longitude: lng ? parseFloat(lng) : undefined,
  };
}

/** Is this a link to a single Google Maps place (or a short link that may be one)? */
export function isMapsPlaceUrl(text: string): boolean {
  return /^https?:\/\/((www\.)?google\.[a-z.]+\/maps\/place\/|maps\.google\.[a-z.]+\/|maps\.app\.goo\.gl\/|goo\.gl\/maps\/)/i.test(text.trim());
}

/** Parse "4,3" or "4.3" into a number. */
export function parseLocaleNumber(text: string): number | undefined {
  const match = (text || '').match(/\d[\d.,\s]*/);
  if (!match) return undefined;
  const raw = match[0].replace(/\s/g, '');
  // "1,234" / "1.234" (thousands) versus "4,3" (decimal)
  const normalized = /^\d{1,3}([.,]\d{3})+$/.test(raw) ? raw.replace(/[.,]/g, '') : raw.replace(',', '.');
  const n = parseFloat(normalized);
  return isNaN(n) ? undefined : n;
}
