/**
 * One-line notice when a newer version is on npm. Checked at most once a day,
 * in the background, and never blocks a run.
 */

import fs from 'fs';
import path from 'path';
import { geoleadsHome } from '../core/store';

const CACHE_FILE = () => path.join(geoleadsHome(), 'update-check.json');
const DAY = 24 * 60 * 60 * 1000;

function newer(latest: string, current: string): boolean {
  const a = latest.split('.').map(Number);
  const b = current.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  }
  return false;
}

/** Start the check; the returned promise gives the notice text, or '' (never rejects). */
export function checkForUpdate(current: string): Promise<string> {
  return (async () => {
    let latest = '';
    try {
      const cache = JSON.parse(fs.readFileSync(CACHE_FILE(), 'utf-8'));
      if (Date.now() - cache.checkedAt < DAY) latest = cache.latest;
    } catch { /* no cache yet */ }

    if (!latest) {
      const res = await fetch('https://registry.npmjs.org/geoleads/latest', { signal: AbortSignal.timeout(2500) });
      latest = ((await res.json()) as { version?: string }).version || '';
      fs.mkdirSync(path.dirname(CACHE_FILE()), { recursive: true });
      fs.writeFileSync(CACHE_FILE(), JSON.stringify({ checkedAt: Date.now(), latest }));
    }
    return latest && newer(latest, current) ? `GeoLeads ${latest} is available (you have ${current}). Update: npm install -g geoleads@latest` : '';
  })().catch(() => '');
}
