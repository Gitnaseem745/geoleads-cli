/**
 * Cleaning of contact data: international phone numbers, WhatsApp links,
 * email classification and deliverability.
 */

import dns from 'dns';
import { parsePhoneNumberFromString, getCountries, type CountryCode } from 'libphonenumber-js/max';

/** Addresses of a role or department rather than a person. */
const ROLE_LOCAL_PARTS = new Set([
  'info', 'contact', 'contactus', 'hello', 'hi', 'sales', 'support', 'help', 'admin', 'office', 'enquiry',
  'enquiries', 'inquiry', 'inquiries', 'booking', 'bookings', 'reservations', 'reservation', 'mail', 'team',
  'service', 'services', 'customercare', 'care', 'marketing', 'hr', 'careers', 'jobs', 'accounts', 'billing',
  'orders', 'order', 'shop', 'store', 'frontdesk', 'reception', 'appointments', 'appointment', 'general',
  'feedback', 'media', 'press', 'business', 'studio', 'clinic', 'webmaster', 'noreply', 'no-reply',
]);

export function emailType(email: string): 'role' | 'personal' | '' {
  if (!email.includes('@')) return '';
  const local = email.split('@')[0].toLowerCase().replace(/[._-]?\d+$/, '');
  return ROLE_LOCAL_PARTS.has(local) || ROLE_LOCAL_PARTS.has(local.replace(/[._-]/g, '')) ? 'role' : 'personal';
}

/** Best email to contact: a role address first, then the first one found. */
export function pickPrimaryEmail(emails: string[]): string {
  return emails.find((e) => emailType(e) === 'role') || emails[0] || '';
}

const mxCache = new Map<string, Promise<'yes' | 'no' | 'unknown'>>();

/** Does the email's domain accept mail? Checked with a DNS MX lookup. */
export function checkDeliverable(email: string): Promise<'yes' | 'no' | 'unknown'> {
  const domain = email.split('@')[1]?.toLowerCase();
  if (!domain) return Promise.resolve('no');
  let result = mxCache.get(domain);
  if (!result) {
    const lookup = dns.promises.resolveMx(domain).then(
      (records) => (records.some((r) => r.exchange && r.exchange !== '.') ? 'yes' as const : 'no' as const),
      (err: NodeJS.ErrnoException) => (['ENOTFOUND', 'ENODATA'].includes(err.code || '') ? 'no' as const : 'unknown' as const),
    );
    const timeout = new Promise<'unknown'>((resolve) => setTimeout(() => resolve('unknown'), 5000).unref());
    result = Promise.race([lookup, timeout]);
    mxCache.set(domain, result);
  }
  return result;
}

let countryNames: Map<string, CountryCode> | null = null;

/** Country named at the end of an address ("..., Germany"), if any. */
export function countryFromAddress(address: string): CountryCode | undefined {
  if (!countryNames) {
    countryNames = new Map();
    const names = new Intl.DisplayNames(['en'], { type: 'region' });
    for (const code of getCountries()) {
      const name = names.of(code);
      if (name) countryNames.set(name.toLowerCase(), code);
    }
    for (const [alias, code] of [['usa', 'US'], ['uk', 'GB'], ['uae', 'AE'], ['united states of america', 'US']] as const) {
      countryNames.set(alias, code);
    }
  }
  const last = address.split(',').pop()?.replace(/\d+/g, '').trim().toLowerCase() || '';
  return countryNames.get(last);
}

/** Region of the computer's locale, e.g. "en-IN" gives IN. */
export function countryFromLocale(): CountryCode | undefined {
  try {
    const region = new Intl.Locale(Intl.DateTimeFormat().resolvedOptions().locale).maximize().region;
    return region && (getCountries() as string[]).includes(region) ? (region as CountryCode) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * International format and a WhatsApp link (mobiles only) for a phone number.
 * The country comes from the --country option, then the address, then the locale.
 */
export function formatPhone(raw: string, address: string, defaultCountry?: string): { phoneIntl: string; whatsapp: string } {
  if (!raw) return { phoneIntl: '', whatsapp: '' };
  const country = (defaultCountry?.toUpperCase() as CountryCode | undefined) || countryFromAddress(address) || countryFromLocale();
  const parsed = parsePhoneNumberFromString(raw, country);
  if (!parsed || !parsed.isValid()) return { phoneIntl: '', whatsapp: '' };
  const type = parsed.getType();
  const mobile = type === 'MOBILE' || type === 'FIXED_LINE_OR_MOBILE';
  return {
    phoneIntl: parsed.formatInternational(),
    whatsapp: mobile ? `https://wa.me/${parsed.number.replace(/\D/g, '')}` : '',
  };
}

/** Digits used to compare phone numbers (the last 10 digits). */
export function phoneDigits(phone: string): string {
  return phone.replace(/\D/g, '').slice(-10);
}
