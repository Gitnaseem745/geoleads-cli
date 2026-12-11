/**
 * Lead filters and the do-not-contact list.
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import type { Business, LeadFilters } from '../types';
import { phoneDigits } from './contact';

/**
 * Filters that can be checked from the Maps listing alone, before the slow
 * website visit. Returns the reason a lead is rejected, or null.
 */
export function rejectBeforeVisit(b: Business, f: LeadFilters): string | null {
  if (!f.includeClosed && /permanently closed/i.test(b.businessStatus)) return 'permanently closed';
  if (f.website === true && !b.website) return 'no website';
  if (f.website === false && b.website) return 'has a website';
  if (f.hasPhone && !b.phone) return 'no phone';
  if (f.minRating !== undefined && (b.rating ?? 0) < f.minRating) return `rating below ${f.minRating}`;
  if (f.minReviews !== undefined && (b.reviews ?? 0) < f.minReviews) return `fewer than ${f.minReviews} reviews`;
  return null;
}

/** Filters that need the website visit (emails). */
export function rejectAfterVisit(b: Business, f: LeadFilters): string | null {
  if (f.hasEmail && !b.email) return 'no email';
  return null;
}

/** Default location of the do-not-contact list, used automatically when it exists. */
export const DEFAULT_DNC_FILE = path.join(os.homedir(), '.geoleads', 'do-not-contact.txt');

/**
 * Do-not-contact list: one entry per line, each a phone number, an email,
 * a website domain or a business name. Lines starting with # are comments.
 */
export class DoNotContact {
  private phones = new Set<string>();
  private emails = new Set<string>();
  private domains = new Set<string>();
  private names = new Set<string>();
  readonly size: number;

  constructor(lines: string[]) {
    for (const raw of lines) {
      const line = raw.trim().toLowerCase();
      if (!line || line.startsWith('#')) continue;
      if (line.includes('@')) this.emails.add(line);
      else if (/^\+?[\d\s()-]{7,}$/.test(line)) this.phones.add(phoneDigits(line));
      else if (/^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+\/?$/.test(line)) this.domains.add(hostOf(line));
      else this.names.add(normName(line));
    }
    this.size = this.phones.size + this.emails.size + this.domains.size + this.names.size;
  }

  static load(file?: string): DoNotContact | null {
    const target = file || (fs.existsSync(DEFAULT_DNC_FILE) ? DEFAULT_DNC_FILE : '');
    if (!target) return null;
    if (!fs.existsSync(target)) throw new Error(`Do-not-contact file not found: ${path.resolve(target)}`);
    return new DoNotContact(fs.readFileSync(target, 'utf-8').split(/\r?\n/));
  }

  matches(b: Business): boolean {
    if (b.phone && this.phones.has(phoneDigits(b.phone))) return true;
    if (b.emails.some((e) => this.emails.has(e.toLowerCase()))) return true;
    if (b.website && this.domains.has(hostOf(b.website))) return true;
    for (const email of b.emails) {
      if (this.domains.has(email.split('@')[1]?.toLowerCase() || '')) return true;
    }
    return this.names.has(normName(b.name));
  }
}

function hostOf(url: string): string {
  try {
    return new URL(url.includes('://') ? url : `https://${url}`).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return url;
  }
}

function normName(name: string): string {
  return name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** Fill a message template: "Hi {name}, I saw your {category} in {city}..." */
export function renderTemplate(template: string, b: Business): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = (b as unknown as Record<string, unknown>)[key];
    if (value === undefined || value === null) return match;
    return Array.isArray(value) ? value.join(', ') : String(value);
  });
}
