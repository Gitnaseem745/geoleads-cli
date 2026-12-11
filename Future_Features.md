# Future Features

Ideas to make GeoLeads stand out among open-source lead tools, ordered from big to small.
Effort: **S** = up to a day, **M** = a few days, **L** = a week or more.

## Where to start

If only five get built, build these, in this order:

1. [Smarter deduplication](#12-smarter-deduplication) (S): today, valid leads are lost
2. [Tests and CI](#14-tests-and-ci) (M): shows the moment Google changes its page
3. [Resume](#2-resume-an-interrupted-run) (M): the natural next step after auto-save
4. [More lead data](#4-more-lead-data) (S): the most value per line of code
5. [CSV / JSON export](#13-csv-and-json-export) (S): opens GeoLeads to every other tool

---

## Big features

### 1. Lead scoring: "who should I call first?" (M)

Most scrapers hand over a list. GeoLeads could hand over a *ranked* list, with a score from 0 to 100 and the reason:

| Business | Score | Why |
| :--- | :---: | :--- |
| Sharma Dental | 92 | 4.6★, 310 reviews, **no website** |
| City Gym | 71 | Website not mobile-friendly, no HTTPS |

Presets match what the user sells: `--score web-design`, `--score seo`, `--score social-media`.
**This is the strongest candidate for the feature people remember GeoLeads for.**

### 2. Resume an interrupted run (M)

Results are now saved as they arrive, but a restarted run starts from zero. Store finished cities and listing URLs in a small state file, so `geoleads resume` continues where it stopped. Essential for runs that take hours.

### 3. Local web dashboard (L)

`geoleads ui` opens a page at `localhost` with a search form, live results, filters and export buttons. It opens the tool to marketers and shop owners who never use a terminal. Everything stays on the user's computer, which paid tools cannot claim.

### 4. More lead data (S)

Already visible on the pages GeoLeads visits, but not collected yet:

- Rating and number of reviews
- Category ("Gym", "Dental clinic")
- Latitude, longitude and Google Maps link
- Opening hours, price level, "permanently closed"
- **All** emails found, not only the first

Lead scoring (1) needs this first.

### 5. Monitoring: only new leads (M)

Keep a local SQLite history. `geoleads "cafes in Pune" --new-only` then returns only businesses not seen before. Newly opened businesses are the warmest leads, since they still need a website, signage and suppliers.

### 6. Area search that finds everything (L)

One Maps search shows about 120 places at most, however big the city. Split the city into a grid, search each cell and merge: `--grid 2km`. Complete coverage is a clear advantage over other free tools. It needs coordinates (4) and deduplication (12).

### 7. Use from code and from AI assistants (M)

- **npm library**: `import { scrape } from 'geoleads'`
- **MCP server**: lets Claude and other assistants run "find 20 dentists in Jaipur without a website"

Few lead tools offer the second one, so it could bring a lot of attention.

---

## Medium features

### 8. Outreach helpers (S)

- Click-to-chat WhatsApp link next to each mobile number
- Status dropdown in Excel (New / Called / Interested / Closed)
- Personalised message column from a template: `"Hi {name}, I noticed..."`

### 9. Website audit columns (M)

While already visiting each site for emails, record: HTTPS, mobile-friendly, platform (WordPress, Wix, Shopify), and dead links. Feeds lead scoring.

### 10. Send leads where people work (M)

Google Sheets, HubSpot, Notion, Airtable, or a generic `--webhook URL`. Start with the webhook: it reaches n8n, Zapier and Make in one go.

### 11. Clean contact data (S)

- Phones in international format (`+91 98765 43210`)
- Check that the email domain can receive mail (free DNS MX lookup)
- Separate `info@` addresses from personal ones

### 12. Smarter deduplication (S)

Duplicates are detected by name alone, so **chains lose leads**: five "Anytime Fitness" branches in one city become one. Compare the Maps place ID instead, or name plus address.

### 13. CSV and JSON export (S)

Choose by extension: `-o leads.csv`, `-o leads.json`.

### 14. Tests and CI (M)

There are no automated tests yet. Useful, in order:

1. Unit tests for email, phone and social extraction
2. GitHub Actions on Windows, macOS and Linux
3. A daily live check that opens an issue if Google changes its page and the selectors break

Fast reaction to such changes is what keeps users loyal to a scraper.

### 15. Docker image (S)

`docker run geoleads "cafes in Pune"`: Chrome included, so no setup at all on servers.

---

## Small features and quick fixes

| Idea | Why |
| :--- | :--- |
| Faster email search | Up to four extra pages are opened per site even after the email is found, because all four social links must be found too |
| Precise social links | Links are matched by substring, so `fedex.com` counts as `x.com`; bare `facebook.com` links are kept too |
| Cookie consent in any language | The "Accept all" button is only recognised in English |
| Filters | `--no-website`, `--has-phone`, `--min-rating 4` |
| `geoleads init` | Asks a few questions, then builds the command for beginners |
| Config file | `.geoleadsrc` for default options |
| `--quiet` and `--json-logs` | For scripts and cron jobs |
| `p` key to pause and resume | Pausing without leaving the program |
| Time remaining | "About 12 min left" on bulk runs |
| Place URL as query | `geoleads https://maps.google.com/...` for a single business |
| Language option | `--lang hi`; results are always requested in English today |
| Ready-made lists | Built-in city files: `-p @india-top50` |
| Update notice | One line when a newer version is on npm |

---

## Growing the project

- **Demo GIF at the top of the README.** The biggest single improvement for GitHub stars.
- **`good first issue` labels.** The table above is a ready supply.
- **Issue templates** asking for OS, Node version and log output.
- **`CONTRIBUTING.md` and `CHANGELOG.md`.** Cheap signs of an active project.
- **Comparison table** against paid tools: price, limits, privacy.
- **Recipes in `/examples`**: "Web designers: find shops without a website".
- **Calmer claims in the README.** Phrases such as "100% bypass" invite doubt; facts and a GIF convince more.

## Staying responsible

Trust is a feature too. These lower the risk for users:

- Respect `robots.txt` when visiting business websites
- `--exclude-personal-emails`, for GDPR
- A do-not-contact list skipped in every export
- Polite default speeds, with automatic slowdown when Google pushes back
- An optional official **Google Places API** mode for those who need to comply with Google's terms
