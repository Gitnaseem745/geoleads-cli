# Changelog

All notable changes to GeoLeads. The format follows [Keep a Changelog](https://keepachangelog.com/), and versions follow [Semantic Versioning](https://semver.org/).

## [2.0.0] — 2026-12-12

The biggest release so far: GeoLeads now tells you who to call first, covers whole cities, and fits into your other tools.

### Added

- **Lead scoring** (0–100) with reasons, and presets for what you sell: `--score general | web-design | seo | social-media`. Results are sorted best first (`--sort maps` keeps Google's order).
- **More data per business**: rating, review count, category, latitude/longitude, Google Maps link, place ID, opening hours, price level, business status, and every email found.
- **Website audit**: HTTPS, mobile-friendly, platform (WordPress, Wix, Shopify, …) and broken websites.
- **Clean contact data**: international phone format, click-to-chat WhatsApp links for mobiles, role/personal email type, and a DNS check that the email domain accepts mail.
- **Filters**: `--website` / `--no-website`, `--has-phone`, `--has-email`, `--min-rating`, `--min-reviews`, `--include-closed`.
- **Grid search** (`--grid <km>`, `--area`) to cover a whole city beyond the ~120 results of one search.
- **Resume** an interrupted run: `geoleads resume` or `--resume`.
- **New-only mode** (`--new-only`) with a local history of found businesses.
- **Do-not-contact list** (`--dnc`, or `~/.geoleads/do-not-contact.txt`).
- **Personalised messages** with `--message "Hi {name}…"`, and a **Lead Status** dropdown in Excel.
- **CSV and JSON** output, chosen by the file extension.
- **Integrations**: `--webhook` (n8n, Zapier, Make, Google Sheets via Apps Script), `--hubspot`, `--notion`, `--airtable`.
- **Web dashboard**: `geoleads ui`.
- **MCP server** for Claude and other AI assistants: `geoleads mcp`.
- **Node.js library** with TypeScript types: `import { scrape } from 'geoleads'`.
- **Official Google Places API mode**: `--places-api`.
- **Docker image** with Chromium included.
- **Pause and resume** with the `p` key, and time-remaining estimates.
- **`geoleads init`** setup wizard, **`.geoleadsrc`** defaults file, **built-in city lists** (`-p @india-top50`, `geoleads lists`).
- **`--lang`** for the Google Maps language, **`--country`** for phone numbers.
- **`--quiet`** and **`--json-logs`** for scripts, and a once-a-day update notice (`--no-update-check`).
- Unit tests, CI on Windows, macOS and Linux, and a daily live check against Google Maps.

### Changed

- **Requires Node.js 20 or newer.** Node 18 reached end of life in April 2025, and the HTML parser GeoLeads uses no longer supports it.
- Duplicates are detected by Google place ID (or name + address), so chain branches are no longer merged.
- Each browser is reused for all of its searches, and a stuck listing no longer stops the whole search.
- Website visits stop at the first page with an email, and respect `robots.txt`.
- Social links are matched by exact hostname (`fedex.com` is no longer taken for X), and share buttons are ignored.
- Google's cookie consent page is handled in every language.
- GeoLeads slows down automatically when Google asks, and stops safely if it keeps asking.
- The `--limit` maximum is now 120 (Google Maps' own limit for one search).
- The Excel layout has new columns; the metadata row above city sheets was replaced by the summary sheet.

### Removed

- The unused `chalk` and `ora` dependencies.

## [1.3.2]

### Fixed

- "Chrome not found" errors: GeoLeads now finds an installed Chrome, Edge, Brave or Chromium, or downloads Chrome at runtime, instead of relying on npm install scripts. Added `--chrome-path` and `--install-browser`.
- Results are saved continuously and on `Ctrl+C`, closing the terminal or a crash.

## [1.3.0]

- Direct Google Maps navigation instead of Google Search results.
- Multi-keyword × multi-city bulk mode with parallel browsers.

[2.0.0]: https://github.com/Gitnaseem745/geoleads-cli/releases/tag/v2.0.0
[1.3.2]: https://www.npmjs.com/package/geoleads/v/1.3.2
[1.3.0]: https://www.npmjs.com/package/geoleads/v/1.3.0
