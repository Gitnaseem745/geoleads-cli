/**
 * Input validation helpers for CLI arguments.
 */

import path from 'path';
import fs from 'fs';

/**
 * Social media and directory domains that are not a business's own website.
 */
export const SOCIAL_MEDIA_DOMAINS: string[] = [
  'facebook.com', 'fb.com', 'instagram.com', 'twitter.com', 'x.com', 'linkedin.com', 'youtube.com', 'youtu.be',
  'tiktok.com', 'pinterest.com', 'snapchat.com', 'reddit.com', 'tumblr.com', 'whatsapp.com', 'wa.me', 'telegram.org',
  't.me', 'discord.com', 'discord.gg', 'threads.net', 'yelp.com', 'tripadvisor.com', 'tripadvisor.in', 'zomato.com',
  'swiggy.com', 'justdial.com', 'indiamart.com', 'google.com', 'maps.google.com', 'play.google.com', 'apps.apple.com',
  'apple.com', 'wikipedia.org', 'booking.com', 'makemytrip.com', 'goibibo.com', 'linktr.ee', 'practo.com',
];

/**
 * Check if a URL belongs to a social media or non-business domain.
 */
export function isSocialMediaUrl(url: string): boolean {
  if (!url) return false;
  try {
    const hostname = new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    return SOCIAL_MEDIA_DOMAINS.some((domain) => hostname === domain || hostname.endsWith('.' + domain));
  } catch {
    return false;
  }
}

/**
 * Validate the search query.
 */
export function validateQuery(query: unknown): string {
  if (!query || typeof query !== 'string' || query.trim().length === 0) {
    throw new Error('Search query is required and must be a non-empty string.');
  }
  return query.trim();
}

/**
 * Validate the result limit.
 */
export function validateLimit(limit: unknown): number {
  const num = parseInt(String(limit), 10);
  if (isNaN(num) || num < 1) {
    throw new Error('Limit must be a positive integer.');
  }
  if (num > 120) {
    throw new Error('Limit cannot exceed 120 (the most Google Maps shows for one search). Use --grid to cover a whole city.');
  }
  return num;
}

/**
 * Validate the output file path.
 */
export function validateOutput(output: unknown): string {
  if (!output || typeof output !== 'string') {
    throw new Error('Output file path must be a non-empty string.');
  }
  const ext = path.extname(output).toLowerCase();
  if (!['.xlsx', '.csv', '.json'].includes(ext)) {
    throw new Error('Output file must end in .xlsx, .csv or .json');
  }
  return output;
}

/** Folder with the ready-made lists shipped with GeoLeads. */
export const LISTS_DIR = [path.resolve(__dirname, '../../lists'), path.resolve(__dirname, '../../../lists')].find((d) => fs.existsSync(d)) || path.resolve(__dirname, '../../lists');

/** Names of the ready-made lists, e.g. "india-top50". */
export function availableLists(): string[] {
  try {
    return fs.readdirSync(LISTS_DIR).filter((f) => f.endsWith('.txt')).map((f) => f.replace(/\.txt$/, '')).sort();
  } catch {
    return [];
  }
}

/**
 * Read a list file: one entry per line, blank lines and # comments skipped,
 * duplicates removed. "@name" reads a ready-made list.
 */
export function readListFile(filePath: string, what: 'cities' | 'keywords'): string[] {
  if (!filePath || typeof filePath !== 'string') {
    throw new Error(`The ${what} file path must be a non-empty string.`);
  }

  let resolvedPath = path.resolve(filePath);
  if (filePath.startsWith('@')) {
    const name = filePath.slice(1);
    resolvedPath = path.join(LISTS_DIR, `${name}.txt`);
    if (!fs.existsSync(resolvedPath)) {
      throw new Error(`Unknown list "@${name}". Available: ${availableLists().map((l) => '@' + l).join(', ')}`);
    }
  }

  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`The ${what} file was not found: ${resolvedPath}`);
  }

  const lines = fs.readFileSync(resolvedPath, 'utf-8')
    .replace(/^﻿/, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));

  const unique = [...new Map(lines.map((l) => [l.toLowerCase(), l])).values()];
  if (unique.length === 0) {
    throw new Error(`The ${what} file is empty. Add one entry per line.`);
  }
  return unique;
}

/** Validate and read the params file (list of cities, one per line). */
export function validateAndReadParams(filePath: string): string[] {
  return readListFile(filePath, 'cities');
}

/** Validate and read the keywords file (one keyword per line). */
export function validateAndReadKeywords(filePath: string): string[] {
  return readListFile(filePath, 'keywords');
}

/**
 * Validate that query contains [city] placeholder when params mode is used.
 */
export function hasPlaceholder(query: string): boolean {
  return /\[city\]/i.test(query);
}

/**
 * Check if query contains [keyword] placeholder.
 */
export function hasKeywordPlaceholder(query: string): boolean {
  return /\[keyword\]/i.test(query);
}
