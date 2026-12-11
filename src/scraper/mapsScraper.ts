/**
 * Google Maps scraping: search results (the listing feed) and place details.
 *
 * One MapsSession per browser keeps two tabs open: the search results, which can
 * be scrolled for more listings at any time, and a tab for place details.
 */

import type { Browser, Page } from 'puppeteer-core';
import { parseMapsUrl, parseLocaleNumber } from '../parser/extractData';
import { randomDelay, shortDelay } from '../utils/delay';
import { emptyBusiness, type Business } from '../types';

/** Google answered with its "unusual traffic" page. */
export class BlockedError extends Error {
  constructor() {
    super('Google is asking to slow down (unusual traffic page).');
  }
}

/** What to search: a query, optionally centred on a grid cell, or a single place URL. */
export interface SearchTarget {
  query: string;
  cell?: { lat: number; lng: number; zoom: number };
  placeUrl?: string;
}

const USER_AGENTS: string[] = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
];

export function getRandomUA(): string {
  return USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
}

export async function preparePage(page: Page, lang: string): Promise<void> {
  await page.setUserAgent(getRandomUA());
  await page.setExtraHTTPHeaders({ 'Accept-Language': `${lang},en;q=0.8` });
}

async function assertNotBlocked(page: Page): Promise<void> {
  const url = page.url();
  if (url.includes('/sorry/')) throw new BlockedError();
  const captcha = await page.$('#captcha-form, form[action*="/sorry/"]').catch(() => null);
  if (captcha) throw new BlockedError();
}

/**
 * Google's cookie consent page (shown in the EU/UK). Chooses "Reject all",
 * found by the form's hidden field rather than its label, so it works in every language.
 */
async function handleConsent(page: Page): Promise<void> {
  if (!page.url().includes('consent.google.')) return;
  const clicked = await page.evaluate(() => {
    const forms = Array.from(document.querySelectorAll('form'));
    const reject = forms.find((f) => f.querySelector('input[name="set_eom"][value="true"]')) || forms[0];
    const button = reject?.querySelector('button, input[type="submit"]') as HTMLElement | null;
    button?.click();
    return !!button;
  });
  if (clicked) await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 15000 }).catch(() => {});
}

function searchUrl(target: SearchTarget, lang: string): string {
  const where = target.cell ? `/@${target.cell.lat.toFixed(6)},${target.cell.lng.toFixed(6)},${target.cell.zoom}z` : '';
  return `https://www.google.com/maps/search/${encodeURIComponent(target.query)}${where}?hl=${encodeURIComponent(lang)}`;
}

/** Same place even if the URL's tracking parameters differ. */
function listingKey(url: string): string {
  return parseMapsUrl(url).cid || url.split('?')[0];
}

/** Listing URLs of a search, loaded on demand by scrolling the results. */
export class ListingFeed {
  private queue: string[] = [];
  private seen = new Set<string>();
  private ended = false;
  private idleScrolls = 0;

  constructor(private readonly page: Page | null, initial: string[] = []) {
    for (const url of initial) this.add(url);
    if (!page) this.ended = true;
  }

  private add(url: string): boolean {
    const key = listingKey(url);
    if (this.seen.has(key)) return false;
    this.seen.add(key);
    this.queue.push(url);
    return true;
  }

  /** Next listing URL, or null when the results are exhausted. */
  async next(): Promise<string | null> {
    while (!this.queue.length && !this.ended) await this.loadMore();
    return this.queue.shift() ?? null;
  }

  private async loadMore(): Promise<void> {
    const page = this.page!;
    const urls = await page.evaluate(() =>
      Array.from(document.querySelectorAll('a[href*="/maps/place/"]')).map((a) => (a as HTMLAnchorElement).href),
    ).catch(() => [] as string[]);
    const added = urls.filter((u) => this.add(u)).length;
    if (added) {
      this.idleScrolls = 0;
      return;
    }

    const state = await page.evaluate(() => {
      const feed = document.querySelector('div[role="feed"]');
      if (!feed) return 'nofeed';
      feed.scrollTop = feed.scrollHeight;
      // The end-of-list marker has no stable text across languages; its class does.
      return document.querySelector('span.HlvSq') ? 'end' : 'scrolled';
    }).catch(() => 'nofeed');

    this.idleScrolls++;
    if (state !== 'scrolled' || this.idleScrolls >= 8) {
      this.ended = true;
      return;
    }
    await randomDelay(1000, 2000);
  }
}

export class MapsSession {
  private searchPage?: Page;
  private detailPage?: Page;

  constructor(private readonly browser: Browser, private readonly lang: string) {}

  private async page(kind: 'search' | 'detail'): Promise<Page> {
    const existing = kind === 'search' ? this.searchPage : this.detailPage;
    if (existing && !existing.isClosed()) return existing;
    const page = (await this.browser.newPage()) as unknown as Page;
    await preparePage(page, this.lang);
    if (kind === 'search') this.searchPage = page;
    else this.detailPage = page;
    return page;
  }

  /** Start a search and return its listing feed. */
  async search(target: SearchTarget): Promise<ListingFeed> {
    if (target.placeUrl) return new ListingFeed(null, [target.placeUrl]);

    const page = await this.page('search');
    await page.goto(searchUrl(target, this.lang), { waitUntil: 'networkidle2', timeout: 45000 });
    await handleConsent(page);
    await assertNotBlocked(page);
    await page.waitForSelector('div[role="feed"], h1', { timeout: 10000 }).catch(() => {});
    await shortDelay();

    // A query that matches one place opens that place directly.
    const single = await page.evaluate(() => !document.querySelector('div[role="feed"]') && !!document.querySelector('h1')).catch(() => false);
    if (single) return new ListingFeed(null, [page.url()]);
    return new ListingFeed(page);
  }

  /** Details of one place. Returns a business without a name if the page did not load. */
  async place(url: string): Promise<Business> {
    const page = await this.page('detail');
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 }).catch(() => {});
    await handleConsent(page);
    await assertNotBlocked(page);
    await page.waitForSelector('h1', { timeout: 8000 }).catch(() => {});
    await shortDelay();

    const raw = await page.evaluate(() => {
      const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() || '';
      const h1 = document.querySelector('h1.DUwDvf') || document.querySelector('h1');
      const header = h1?.closest('div.TIHn2') || h1?.parentElement?.parentElement?.parentElement || null;
      const rating = document.querySelector('div.F7nice span[aria-hidden="true"]');
      const reviews = Array.from(document.querySelectorAll('div.F7nice span[role="img"], div.F7nice span[aria-label]'))
        .map((e) => text(e))
        .find((t) => /^\(?[\d.,\s]+\)?$/.test(t) && t.includes('('));

      const hours = Array.from(document.querySelectorAll('table tr button[data-value]'))
        .map((b) => b.getAttribute('data-value') || '')
        .filter(Boolean);
      const headerText = text(header);
      const price = Array.from(header?.querySelectorAll('span') || [])
        .map((s) => text(s))
        .find((t) => /^[₹$€£¥₩₺₽]{1,4}(\s?[\d.,]+\s?[–-]\s?[\d.,]+)?$/.test(t)) || '';

      return {
        name: text(h1),
        rating: text(rating),
        reviews: reviews || '',
        category: text(document.querySelector('button.DkEaL')) || text(document.querySelector('span.DkEaL')),
        website: document.querySelector('a[data-item-id="authority"]')?.getAttribute('href') || '',
        address: text(document.querySelector('button[data-item-id="address"]')),
        phone: text(document.querySelector('button[data-item-id^="phone:tel:"]')),
        hours: hours.join('; '),
        price,
        closed: (headerText.match(/(Permanently|Temporarily) closed/i) || [''])[0],
        url: location.href,
      };
    });

    const business = emptyBusiness();
    if (!raw.name) return business;

    const fromListing = parseMapsUrl(url);
    const fromPage = parseMapsUrl(raw.url);
    let website = raw.website;
    if (website.includes('google.com/url')) {
      try {
        website = new URL(website).searchParams.get('q') || website;
      } catch { /* keep as is */ }
    }

    Object.assign(business, {
      name: raw.name,
      category: raw.category,
      rating: parseLocaleNumber(raw.rating),
      reviews: raw.reviews ? parseLocaleNumber(raw.reviews) : undefined,
      website,
      address: raw.address.replace(/^[-]\s*/, '').replace(/^Address:\s*/i, '').replace(/[⁦⁩]/g, '').trim(),
      phone: raw.phone.replace(/[^\d+()\s-]/g, '').trim(),
      hours: raw.hours.replace(/ /g, ' '),
      priceLevel: raw.price,
      businessStatus: raw.closed ? raw.closed.replace(/^./, (c) => c.toUpperCase()) : 'Operational',
      cid: fromListing.cid || fromPage.cid,
      placeId: fromListing.placeId || fromPage.placeId,
      latitude: fromListing.latitude ?? fromPage.latitude,
      longitude: fromListing.longitude ?? fromPage.longitude,
      mapsUrl: raw.url.split('?')[0],
    });
    if (business.cid) business.mapsUrl = `https://www.google.com/maps?cid=${BigInt(business.cid.split(':')[1]).toString()}`;
    return business;
  }

  /** Replace the details tab, e.g. after a page got stuck. */
  async resetDetailPage(): Promise<void> {
    await this.detailPage?.close().catch(() => {});
    this.detailPage = undefined;
  }

  async close(): Promise<void> {
    await this.searchPage?.close().catch(() => {});
    await this.detailPage?.close().catch(() => {});
  }
}
