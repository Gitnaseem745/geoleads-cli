# Contributing to GeoLeads

Thanks for helping! Bug reports, ideas, docs and code are all welcome.

## Quick start

```bash
git clone https://github.com/Gitnaseem745/geoleads-cli.git
cd geoleads-cli
npm install
npm run build
node dist/index.js "cafes in Pune" -l 3     # try it
npm test                                    # unit tests
```

GeoLeads finds or downloads Chrome on first run, so there is nothing else to install.

## Where things are

| Folder | What it does |
| :--- | :--- |
| `src/cli/` | Command-line options, `geoleads init`, keyboard controls |
| `src/core/job.ts` | The engine: searches, workers, the lead pipeline, saving, resume |
| `src/scraper/` | Browser setup, Google Maps pages, websites, grid search, Places API |
| `src/enrich/` | Phone and email cleaning, filters, do-not-contact list, lead scoring |
| `src/exporter/` | Excel, CSV and JSON files |
| `src/integrations/` | Webhook, HubSpot, Notion, Airtable |
| `src/ui/` | The `geoleads ui` dashboard |
| `src/mcp/` | The MCP server for AI assistants |
| `src/lib.ts` | The library API (`import { scrape } from 'geoleads'`) |
| `lists/` | Built-in city lists (`-p @india-top50`) |
| `test/` | Unit tests (`node:test`) |

## Good first contributions

- Add a city list for your country in `lists/` (one city per line, largest first)
- Add a website platform signature in `src/scraper/website.ts`
- Improve a translation-sensitive part, such as detecting closed businesses in other languages
- Write a recipe in `examples/README.md`

Issues labelled [good first issue](https://github.com/Gitnaseem745/geoleads-cli/labels/good%20first%20issue) are a good place to start.

## When Google changes its page

Google Maps selectors live in `src/scraper/mapsScraper.ts`. The daily *Live check* workflow opens an issue when a real search stops returning complete results. Run with `--headful` to watch the browser.

## Pull requests

1. Create a branch: `git checkout -b fix/short-description`
2. Keep changes focused, and add a test when you can
3. Run `npm test`
4. Open the pull request and describe how you tested it

Please be responsible: GeoLeads respects `robots.txt`, slows down when Google asks, and offers an official API mode. Changes that bypass CAPTCHAs or hide from site owners will not be accepted.
