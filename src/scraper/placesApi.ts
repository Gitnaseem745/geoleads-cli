/**
 * Official Google Places API (New) mode, for users who need to stay within
 * Google's terms. Needs an API key in GOOGLE_PLACES_API_KEY; billed by Google.
 */

import { emptyBusiness, type Business } from '../types';
import type { Bounds } from './geo';

const ENDPOINT = 'https://places.googleapis.com/v1/places:searchText';
const FIELDS = [
  'places.id', 'places.displayName', 'places.formattedAddress', 'places.nationalPhoneNumber',
  'places.internationalPhoneNumber', 'places.websiteUri', 'places.rating', 'places.userRatingCount',
  'places.location', 'places.googleMapsUri', 'places.primaryTypeDisplayName', 'places.businessStatus',
  'places.regularOpeningHours.weekdayDescriptions', 'places.priceLevel', 'nextPageToken',
].join(',');

interface ApiPlace {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  nationalPhoneNumber?: string;
  internationalPhoneNumber?: string;
  websiteUri?: string;
  rating?: number;
  userRatingCount?: number;
  location?: { latitude?: number; longitude?: number };
  googleMapsUri?: string;
  primaryTypeDisplayName?: { text?: string };
  businessStatus?: string;
  regularOpeningHours?: { weekdayDescriptions?: string[] };
  priceLevel?: string;
}

const STATUS: Record<string, string> = {
  OPERATIONAL: 'Operational',
  CLOSED_TEMPORARILY: 'Temporarily closed',
  CLOSED_PERMANENTLY: 'Permanently closed',
};

const PRICE: Record<string, string> = {
  PRICE_LEVEL_FREE: 'Free',
  PRICE_LEVEL_INEXPENSIVE: '$',
  PRICE_LEVEL_MODERATE: '$$',
  PRICE_LEVEL_EXPENSIVE: '$$$',
  PRICE_LEVEL_VERY_EXPENSIVE: '$$$$',
};

export function apiPlaceToBusiness(p: ApiPlace): Business {
  const b = emptyBusiness();
  Object.assign(b, {
    name: p.displayName?.text || '',
    category: p.primaryTypeDisplayName?.text || '',
    rating: p.rating,
    reviews: p.userRatingCount,
    phone: p.nationalPhoneNumber || p.internationalPhoneNumber || '',
    phoneIntl: p.internationalPhoneNumber || '',
    website: p.websiteUri || '',
    address: p.formattedAddress || '',
    latitude: p.location?.latitude,
    longitude: p.location?.longitude,
    mapsUrl: p.googleMapsUri || '',
    placeId: p.id || '',
    hours: (p.regularOpeningHours?.weekdayDescriptions || []).join('; '),
    priceLevel: PRICE[p.priceLevel || ''] || '',
    businessStatus: STATUS[p.businessStatus || ''] || 'Operational',
  });
  return b;
}

export function placesApiKey(): string {
  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (!key) {
    throw new Error('--places-api needs an API key in the GOOGLE_PLACES_API_KEY environment variable. See https://developers.google.com/maps/documentation/places/web-service/get-api-key');
  }
  return key;
}

/** Text search, following pages until `limit` places (the API returns at most 60). */
export async function searchPlacesApi(query: string, limit: number, opts: { lang: string; bounds?: Bounds }): Promise<Business[]> {
  const key = placesApiKey();
  const results: Business[] = [];
  let pageToken: string | undefined;

  do {
    const body: Record<string, unknown> = { textQuery: query, pageSize: Math.min(20, limit - results.length), languageCode: opts.lang };
    if (pageToken) body.pageToken = pageToken;
    if (opts.bounds) {
      body.locationRestriction = {
        rectangle: {
          low: { latitude: opts.bounds.south, longitude: opts.bounds.west },
          high: { latitude: opts.bounds.north, longitude: opts.bounds.east },
        },
      };
    }

    const res = await fetch(ENDPOINT, {
      method: 'POST',
      signal: AbortSignal.timeout(30000),
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': FIELDS },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as { places?: ApiPlace[]; nextPageToken?: string; error?: { message?: string } };
    if (!res.ok) throw new Error(`Places API: ${data.error?.message || `HTTP ${res.status}`}`);

    for (const place of data.places || []) results.push(apiPlaceToBusiness(place));
    pageToken = data.nextPageToken;
  } while (pageToken && results.length < limit);

  return results.slice(0, limit);
}
