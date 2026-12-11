/**
 * Business website visit: emails, social profiles and a quick audit
 * (HTTPS, mobile-friendly, platform, broken site). Honours robots.txt.
 */

import type { Browser, Page, HTTPRequest } from 'puppeteer-core';
import { extractEmails, extractSocialLinks } from '../parser/extractData';
import { robotsAllows } from '../parser/robots';
import { shortDelay } from '../utils/delay';
import { preparePage } from './mapsScraper';

export interface WebsiteData {
  emails: string[];
  facebook: string;
  instagram: string;
  twitter: string;
  linkedin: string;
  https?: boolean;
  mobileFriendly?: boolean;
  platform: string;
  websiteStatus: string;
}

const PLATFORMS: [string, RegExp][] = [
  ['WordPress', /wp-content|wp-includes/i],
  ['Wix', /static\.wixstatic\.com|wixsite\.com|_wixCssImports|wix-warmup-data/i],
  ['Shopify', /cdn\.shopify\.com|Shopify\.theme/i],
  ['Squarespace', /static1\.squarespace\.com|squarespace-cdn/i],
  ['Webflow', /data-wf-page|webflow\.(com|io)\//i],
  ['GoDaddy', /img1\.wsimg\.com|godaddy\.com\/websites/i],
  ['Weebly', /editmysite\.com|weebly\.com/i],
  ['Framer', /framerusercontent\.com/i],
  ['Duda', /multiscreensite\.com|dudaone/i],
  ['Hostinger', /zyrosite\.com|hostinger/i],
  ['Google Sites', /sites\.google\.com/i],
  ['Blogger', /blogger\.com\/static|\.blogspot\./i],
  ['Joomla', /\/media\/jui\/|content="Joomla/i],
  ['Drupal', /drupal-settings-json|\/sites\/default\/files\//i],
  ['Magento', /mage\/cookies|Magento_/i],
  ['Next.js', /__NEXT_DATA__|\/_next\/static\//],
];

export function detectPlatform(html: string): string {
  for (const [name, pattern] of PLATFORMS) if (pattern.test(html)) return name;
  const generator = html.match(/<meta[^>]+name=["']generator["'][^>]+content=["']([^"']+)/i)?.[1];
  return generator ? generator.split(/[\s,]/)[0] : '';
}

export function isMobileFriendly(html: string): boolean {
  return /<meta[^>]+name=["']?viewport["']?[^>]*content=["'][^"']*width=device-width/i.test(html);
}

const CONTACT_PATHS = ['/contact', '/contact-us', '/about', '/about-us'];

export async function visitWebsite(browser: Browser, url: string, opts: { respectRobots: boolean; lang: string }): Promise<WebsiteData> {
  const result: WebsiteData = { emails: [], facebook: '', instagram: '', twitter: '', linkedin: '', platform: '', websiteStatus: '' };

  if (opts.respectRobots && !(await robotsAllows(url))) {
    result.websiteStatus = 'Blocked by robots.txt';
    return result;
  }

  let page: Page | undefined;
  try {
    page = (await browser.newPage()) as unknown as Page;
    await preparePage(page, opts.lang);
    await page.setRequestInterception(true);
    page.on('request', (req: HTTPRequest) => {
      if (['image', 'stylesheet', 'font', 'media'].includes(req.resourceType())) req.abort().catch(() => {});
      else req.continue().catch(() => {});
    });

    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => null);
    if (!response) {
      result.websiteStatus = 'Dead';
      return result;
    }
    const status = response.status();
    result.websiteStatus = status >= 400 ? `HTTP ${status}` : 'OK';
    result.https = page.url().startsWith('https:');
    await shortDelay();

    const collect = (html: string) => {
      for (const email of extractEmails(html)) {
        if (!result.emails.some((e) => e.toLowerCase() === email.toLowerCase())) result.emails.push(email);
      }
      const socials = extractSocialLinks(html);
      for (const key of ['facebook', 'instagram', 'twitter', 'linkedin'] as const) {
        if (!result[key] && socials[key]) result[key] = socials[key]!;
      }
    };

    const html = await page.content();
    result.mobileFriendly = isMobileFriendly(html);
    result.platform = detectPlatform(html);
    collect(html);
    if (status >= 400 || result.emails.length) return result;

    // Prefer the site's own contact link, then the usual paths. Stop at the first email.
    const ownContact = await page.evaluate(() => {
      const link = Array.from(document.querySelectorAll('a[href]')).find((a) => /contact|kontakt|contacto|contato|संपर्क/i.test(a.textContent || '') || /contact/i.test(a.getAttribute('href') || ''));
      return link ? (link as HTMLAnchorElement).href : '';
    }).catch(() => '');
    const candidates = [ownContact, ...CONTACT_PATHS.map((p) => new URL(p, url).href)].filter(Boolean);
    const tried = new Set<string>();

    for (const candidate of candidates) {
      if (tried.size >= 3 || result.emails.length) break;
      if (tried.has(candidate) || new URL(candidate).hostname !== new URL(page.url()).hostname) continue;
      tried.add(candidate);
      if (opts.respectRobots && !(await robotsAllows(candidate))) continue;
      const res = await page.goto(candidate, { waitUntil: 'domcontentloaded', timeout: 12000 }).catch(() => null);
      if (!res || res.status() >= 400) continue;
      await shortDelay();
      collect(await page.content());
    }
    return result;
  } catch {
    if (!result.websiteStatus) result.websiteStatus = 'Dead';
    return result;
  } finally {
    if (page) await page.close().catch(() => {});
  }
}
