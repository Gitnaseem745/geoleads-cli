/**
 * Area search: split a city into a grid of cells and search each one, because
 * a single Google Maps search shows at most about 120 places.
 */

export interface Bounds {
  south: number;
  north: number;
  west: number;
  east: number;
}

export interface GridCell {
  lat: number;
  lng: number;
  zoom: number;
  bounds: Bounds;
}

const KM_PER_DEG_LAT = 111.32;
export const MAX_CELLS = 400;

let lastGeocode = 0;

/**
 * Bounding box of a place name, from OpenStreetMap's Nominatim service
 * (max one request per second, as its usage policy asks).
 */
export async function geocodeArea(area: string): Promise<Bounds> {
  const wait = lastGeocode + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastGeocode = Date.now();

  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(area)}`;
  const res = await fetch(url, {
    signal: AbortSignal.timeout(15000),
    headers: { 'User-Agent': 'geoleads-cli (https://github.com/Gitnaseem745/geoleads-cli)' },
  });
  if (!res.ok) throw new Error(`Could not look up "${area}" (HTTP ${res.status})`);
  const [hit] = (await res.json()) as { boundingbox?: string[] }[];
  if (!hit?.boundingbox) throw new Error(`Area not found: "${area}". Try a more precise name, e.g. "Pune, India".`);
  const [south, north, west, east] = hit.boundingbox.map(Number);
  return { south, north, west, east };
}

/** Google Maps zoom level whose 1280-pixel-wide view is about `km` wide. */
export function zoomForWidth(km: number, lat: number): number {
  const metersPerPixel = (km * 1000) / 1280;
  const zoom = Math.log2((156543.03392 * Math.cos((lat * Math.PI) / 180)) / metersPerPixel);
  return Math.max(10, Math.min(18, Math.round(zoom)));
}

/** Cells of `km` by `km` covering the bounds, row by row. */
export function buildGrid(bounds: Bounds, km: number): GridCell[] {
  if (!(km > 0)) throw new Error('Grid cell size must be a positive number of km.');
  const midLat = (bounds.south + bounds.north) / 2;
  const latStep = km / KM_PER_DEG_LAT;
  const lngStep = km / (KM_PER_DEG_LAT * Math.max(0.01, Math.cos((midLat * Math.PI) / 180)));
  const rows = Math.max(1, Math.ceil((bounds.north - bounds.south) / latStep));
  const cols = Math.max(1, Math.ceil((bounds.east - bounds.west) / lngStep));

  if (rows * cols > MAX_CELLS) {
    const suggestion = Math.ceil(km * Math.sqrt((rows * cols) / MAX_CELLS));
    throw new Error(`The grid would have ${rows * cols} cells (maximum ${MAX_CELLS}). Use a larger cell, e.g. --grid ${suggestion}.`);
  }

  const cells: GridCell[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const south = bounds.south + r * latStep;
      const west = bounds.west + c * lngStep;
      const cell = { south, north: south + latStep, west, east: west + lngStep };
      const lat = (cell.south + cell.north) / 2;
      cells.push({ lat, lng: (cell.west + cell.east) / 2, zoom: zoomForWidth(km, lat), bounds: cell });
    }
  }
  return cells;
}

/**
 * Split "cafes in Pune" into the business type and the area.
 * Returns null when the query names no area.
 */
export function splitQuery(query: string): { keyword: string; area: string } | null {
  const match = query.match(/^(.*\S)\s+(?:in|near|around|at)\s+(.+)$/i);
  return match ? { keyword: match[1].trim(), area: match[2].trim() } : null;
}

const countryCache = new Map<string, Promise<string | undefined>>();

/**
 * Country code (e.g. "IN") at a location, from OpenStreetMap's reverse geocoding.
 * Cached per 1° square, so a city needs one request.
 */
export function countryAt(lat: number, lng: number): Promise<string | undefined> {
  const key = `${Math.round(lat)},${Math.round(lng)}`;
  let result = countryCache.get(key);
  if (!result) {
    result = (async () => {
      const wait = lastGeocode + 1100 - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      lastGeocode = Date.now();
      try {
        const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=3&lat=${lat}&lon=${lng}`, {
          signal: AbortSignal.timeout(10000),
          headers: { 'User-Agent': 'geoleads-cli (https://github.com/Gitnaseem745/geoleads-cli)' },
        });
        const data = (await res.json()) as { address?: { country_code?: string } };
        return data.address?.country_code?.toUpperCase();
      } catch {
        return undefined;
      }
    })();
    countryCache.set(key, result);
  }
  return result;
}
