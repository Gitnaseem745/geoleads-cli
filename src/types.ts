/**
 * Shared type definitions for GeoLeads.
 */

/** Represents a scraped business entry. */
export interface Business {
  name: string;
  category: string;
  /** Google rating, 1 to 5 (undefined when the place has no rating) */
  rating?: number;
  /** Number of Google reviews */
  reviews?: number;
  /** Phone as shown on Google Maps */
  phone: string;
  /** Phone in international format, e.g. +91 96361 80333 */
  phoneIntl: string;
  /** Click-to-chat link, for mobile numbers only */
  whatsapp: string;
  /** Best email found (a role address such as info@ is preferred) */
  email: string;
  /** Every email found on the website */
  emails: string[];
  /** "role" for info@, sales@ ...; "personal" otherwise */
  emailType: '' | 'role' | 'personal';
  /** Whether the email's domain accepts mail (DNS MX check) */
  emailDeliverable: '' | 'yes' | 'no' | 'unknown';
  website: string;
  /** Website audit (filled when the website is visited) */
  https?: boolean;
  mobileFriendly?: boolean;
  /** WordPress, Wix, Shopify ... */
  platform: string;
  /** "OK", "Dead", "HTTP 404", "Blocked by robots.txt" ... */
  websiteStatus: string;
  address: string;
  latitude?: number;
  longitude?: number;
  mapsUrl: string;
  /** Google place ID (ChIJ...) when known */
  placeId: string;
  /** Google feature ID (0x...:0x...), stable for a place */
  cid: string;
  /** e.g. "Monday, 9 AM–6 PM; Tuesday, ..." */
  hours: string;
  priceLevel: string;
  /** "Operational", "Temporarily closed" or "Permanently closed" */
  businessStatus: string;
  facebook: string;
  instagram: string;
  twitter: string;
  linkedin: string;
  /** Lead score 0-100 */
  score?: number;
  /** Why the lead got its score */
  scoreReasons: string;
  /** Personalised outreach message */
  message: string;
  /** Search context */
  keyword: string;
  city: string;
  query: string;
  scrapedAt: string;
}

/** Filters a lead must pass to be kept. */
export interface LeadFilters {
  /** true: only with a website; false: only without one */
  website?: boolean;
  hasPhone?: boolean;
  hasEmail?: boolean;
  minRating?: number;
  minReviews?: number;
  includeClosed?: boolean;
}

export type ScorePreset = 'general' | 'web-design' | 'seo' | 'social-media';
export const SCORE_PRESETS: ScorePreset[] = ['general', 'web-design', 'seo', 'social-media'];

/** Everything needed to run a scraping job (CLI, dashboard, MCP and library). */
export interface JobConfig {
  query: string;
  limit: number;
  /** Output file (.xlsx, .csv or .json). No file is written when empty. */
  output?: string;
  headful: boolean;
  cities: string[];
  keywords: string[];
  concurrency: number;
  fast: boolean;
  /** Do not visit business websites (no emails, socials or audit) */
  skipEmails: boolean;
  chromePath?: string;
  /** Interface language for Google Maps, e.g. "en", "hi", "de" */
  lang: string;
  /** Default country for phone numbers (ISO code, e.g. "IN") */
  country?: string;
  /** Grid search: cell size in km */
  grid?: number;
  /** Area to cover in grid mode (defaults to the place in the query) */
  area?: string;
  /** Use the official Google Places API instead of the browser */
  placesApi: boolean;
  score: ScorePreset;
  sort: 'score' | 'maps';
  filters: LeadFilters;
  excludePersonalEmails: boolean;
  /** Do-not-contact list file */
  dnc?: string;
  /** Only keep businesses not seen in earlier runs */
  newOnly: boolean;
  /** Remember scraped businesses for --new-only */
  history: boolean;
  /** Message template, e.g. "Hi {name}, ..." */
  messageTemplate?: string;
  /** Check that email domains accept mail */
  verifyEmails: boolean;
  respectRobots: boolean;
  webhook?: string;
  hubspot: boolean;
  /** Notion database ID */
  notion?: string;
  /** Airtable "baseId/tableName" */
  airtable?: string;
  /** Continue an interrupted run with the same output file */
  resume: boolean;
}

/** Parsed CLI arguments. */
export type ParsedArgs =
  | { command: 'scrape'; job: JobConfig; logMode: 'normal' | 'quiet' | 'json'; updateCheck: boolean }
  | { command: 'resume'; stateFile?: string }
  | { command: 'ui'; port: number; open: boolean }
  | { command: 'mcp' }
  | { command: 'init' }
  | { command: 'lists' }
  | { command: 'install-browser' };

/** Default job settings, used by the library, dashboard and MCP server. */
export function defaultJobConfig(overrides: Partial<JobConfig> & { query: string }): JobConfig {
  return {
    limit: 10,
    headful: false,
    cities: [],
    keywords: [],
    concurrency: 1,
    fast: false,
    skipEmails: false,
    lang: 'en',
    placesApi: false,
    score: 'general',
    sort: 'score',
    filters: {},
    excludePersonalEmails: false,
    newOnly: false,
    history: true,
    verifyEmails: true,
    respectRobots: true,
    hubspot: false,
    resume: false,
    ...overrides,
  };
}

/** A business with every field empty. */
export function emptyBusiness(): Business {
  return {
    name: '', category: '', phone: '', phoneIntl: '', whatsapp: '', email: '', emails: [],
    emailType: '', emailDeliverable: '', website: '', platform: '', websiteStatus: '', address: '',
    mapsUrl: '', placeId: '', cid: '', hours: '', priceLevel: '', businessStatus: '',
    facebook: '', instagram: '', twitter: '', linkedin: '', scoreReasons: '', message: '',
    keyword: '', city: '', query: '', scrapedAt: new Date().toISOString(),
  };
}
