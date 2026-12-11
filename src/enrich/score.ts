/**
 * Lead scoring: "who should I call first?"
 *
 * Each preset rewards what makes a business likely to buy a given service,
 * and returns the reasons so the user can open the call with them.
 */

import type { Business, ScorePreset } from '../types';

interface Factor {
  points: number;
  reason: string;
}

const isClosed = (b: Business) => /closed/i.test(b.businessStatus);
const popular = (b: Business) => (b.reviews ?? 0) >= 50 && (b.rating ?? 0) >= 4;
const websiteDead = (b: Business) => !!b.website && /dead|http [45]\d\d/i.test(b.websiteStatus);
const audited = (b: Business) => !!b.website && b.https !== undefined;

function reviewsFactor(b: Business, big: number, small: number): Factor | null {
  const reviews = b.reviews ?? 0;
  if (reviews >= 100) return { points: big, reason: `${reviews} reviews` };
  if (reviews >= 20) return { points: small, reason: `${reviews} reviews` };
  return null;
}

const PRESETS: Record<ScorePreset, (b: Business) => (Factor | null | false)[]> = {
  general: (b) => [
    (b.rating ?? 0) >= 4.5 && { points: 15, reason: `${b.rating}★` },
    (b.rating ?? 0) >= 4 && (b.rating ?? 0) < 4.5 && { points: 8, reason: `${b.rating}★` },
    b.rating !== undefined && b.rating < 3.5 && { points: -10, reason: `low rating ${b.rating}★` },
    reviewsFactor(b, 15, 8),
    !!b.phone && { points: 15, reason: 'phone' },
    !!b.email && { points: 15, reason: 'email' },
    !!b.whatsapp && { points: 5, reason: 'WhatsApp' },
    !!b.website && !websiteDead(b) && { points: 5, reason: 'website' },
  ],
  'web-design': (b) => [
    !b.website && { points: 45, reason: 'no website' },
    websiteDead(b) && { points: 40, reason: `website broken (${b.websiteStatus})` },
    audited(b) && !websiteDead(b) && b.https === false && { points: 15, reason: 'no HTTPS' },
    audited(b) && !websiteDead(b) && b.mobileFriendly === false && { points: 20, reason: 'not mobile-friendly' },
    /wix|godaddy|weebly|blogger|site123|jimdo/i.test(b.platform) && { points: 5, reason: `built with ${b.platform}` },
    popular(b) && { points: 10, reason: 'popular business' },
    reviewsFactor(b, 10, 5),
    !!b.phone && { points: 5, reason: 'phone' },
  ],
  seo: (b) => [
    !!b.website && !websiteDead(b) && { points: 15, reason: 'has a website to optimise' },
    (b.reviews ?? 0) < 20 && { points: 20, reason: `only ${b.reviews ?? 0} reviews` },
    b.rating !== undefined && b.rating < 4 && { points: 15, reason: `rating ${b.rating}★` },
    audited(b) && b.https === false && { points: 10, reason: 'no HTTPS' },
    audited(b) && b.mobileFriendly === false && { points: 10, reason: 'not mobile-friendly' },
    !b.hours && { points: 5, reason: 'no opening hours listed' },
    !!b.phone && { points: 5, reason: 'phone' },
    !!b.email && { points: 5, reason: 'email' },
  ],
  'social-media': (b) => [
    !b.instagram && { points: 25, reason: 'no Instagram' },
    !b.facebook && { points: 20, reason: 'no Facebook' },
    popular(b) && { points: 15, reason: 'popular business' },
    reviewsFactor(b, 10, 5),
    !!b.website && { points: 5, reason: 'website' },
    !!(b.phone || b.email) && { points: 10, reason: 'contactable' },
  ],
};

const BASE: Record<ScorePreset, number> = { general: 20, 'web-design': 10, seo: 15, 'social-media': 15 };

/** Score 0-100 and its reasons, strongest first. */
export function scoreBusiness(b: Business, preset: ScorePreset = 'general'): { score: number; reasons: string } {
  if (isClosed(b)) return { score: 0, reasons: b.businessStatus };
  const factors = PRESETS[preset](b).filter((f): f is Factor => !!f);
  const total = factors.reduce((sum, f) => sum + f.points, BASE[preset]);
  const reasons = factors
    .filter((f) => f.points > 0)
    .sort((a, b) => b.points - a.points)
    .map((f) => f.reason);
  return { score: Math.max(0, Math.min(100, Math.round(total))), reasons: reasons.join(', ') };
}
