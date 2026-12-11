<div align="center">

# GeoLeads — Free Google Maps Scraper & Lead Generation Tool

**Find local businesses on Google Maps and export ready-to-call leads — phone, WhatsApp, email, website, rating and a lead score — to Excel, CSV or JSON. Free, open source, no API key.**

[![npm version](https://img.shields.io/npm/v/geoleads.svg?style=flat-square)](https://www.npmjs.com/package/geoleads)
[![npm downloads](https://img.shields.io/npm/dm/geoleads.svg?style=flat-square)](https://www.npmjs.com/package/geoleads)
[![CI](https://img.shields.io/github/actions/workflow/status/Gitnaseem745/geoleads-cli/ci.yml?branch=main&style=flat-square&label=tests)](https://github.com/Gitnaseem745/geoleads-cli/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](https://opensource.org/licenses/MIT)
[![Node.js](https://img.shields.io/badge/Node.js-%3E%3D18-success?style=flat-square)](https://nodejs.org/)

<img src="https://raw.githubusercontent.com/Gitnaseem745/geoleads-cli/main/public/demo.svg" alt="GeoLeads Google Maps scraper finding dentists in Jaipur without a website and ranking them by lead score" width="100%">

[Quick start](#-quick-start) · [Features](#-features) · [Lead scoring](#-lead-scoring-who-to-call-first) · [Dashboard](#-web-dashboard) · [AI / MCP](#-use-with-claude-and-other-ai-assistants-mcp) · [Recipes](examples/README.md) · [FAQ](#-faq)

</div>

---

## What is GeoLeads?

GeoLeads is a **Google Maps scraper** for **lead generation**. Type what you are looking for — *"dentists in Jaipur"*, *"cafes in London"*, *"gyms in every big city in India"* — and get a spreadsheet of businesses with their **phone numbers, WhatsApp links, emails, websites, social profiles, ratings, reviews, opening hours and coordinates**.

Unlike most scrapers, GeoLeads also tells you **who to call first**: each lead gets a **score from 0 to 100** and the reason, tuned to what you sell — websites, SEO or social media.

It runs on your own computer, so your searches and leads stay private, and it is free with no usage limits.

**Who uses it:** web designers and agencies looking for clients, freelancers, sales teams, B2B marketers, recruiters and researchers.

## 🚀 Quick start

You need [Node.js](https://nodejs.org/) 18 or newer.

```bash
npm install -g geoleads
geoleads "dentists in Jaipur" -l 20
```

That's it: `results.xlsx` appears in the current folder. GeoLeads uses your installed Chrome or Edge, or downloads Chrome on the first run.

New to the command line? Run **`geoleads init`**: it asks a few questions and builds the command for you. Or open the **[web dashboard](#-web-dashboard)** with `geoleads ui`.

## ✨ Features

**Data for every business**
- Name, category, **rating and review count**, address, **latitude/longitude**, Google Maps link and place ID
- Phone in local and **international format**, with a **click-to-chat WhatsApp link** for mobile numbers
- **Emails** from the business website (all of them, best one first), checked for a working mail domain, and marked as role (`info@`) or personal
- **Facebook, Instagram, X/Twitter and LinkedIn** profiles
- **Website audit**: HTTPS, mobile-friendly, platform (WordPress, Wix, Shopify, …) and broken websites
- Opening hours, price level, and open / temporarily closed / permanently closed

**Finding the right leads**
- 🎯 **Lead scoring** with presets for web design, SEO and social media sellers — [details](#-lead-scoring-who-to-call-first)
- 🔎 **Filters**: `--no-website`, `--has-phone`, `--has-email`, `--min-rating 4`, `--min-reviews 20`
- 🆕 **`--new-only`**: only businesses that were not in your earlier runs — perfect for weekly prospecting
- 🚫 **Do-not-contact list**, skipped in every export
- ✉️ **Personalised messages** from a template: `--message "Hi {name}, I saw your {category}…"`

**Scale**
- 🏙️ **Many cities**: `-p cities.txt`, or built-in lists like `-p @india-top50`, `@usa-top50`, `@uk-top25`
- 🔁 **Every keyword × every city** in one run, one file per keyword and one sheet per city
- 🗺️ **Grid search** with `--grid 2`: covers a whole city cell by cell, beyond the ~120 results Google shows for one search
- ⚡ **Parallel browsers** with `-c 5`

**Reliable**
- 💾 **Saves as it goes**: `Ctrl+C`, a closed terminal or a crash never loses the leads found so far
- ⏸️ **Pause and resume** with the `p` key, and **`geoleads resume`** after an interruption
- 🐢 Slows down automatically when Google asks, and respects website `robots.txt`
- 🌐 Finds or downloads Chrome by itself — [no setup](#chrome-browser-errors)

**Fits your tools**
- 📊 **Excel** with clickable links, a lead-status dropdown, score colours and a summary sheet — or **CSV** and **JSON**
- 🔗 Send leads to **Google Sheets, HubSpot, Notion, Airtable**, or any **webhook** (n8n, Zapier, Make)
- 🖥️ **Web dashboard**, 🤖 **MCP server** for AI assistants, 📦 **Node.js library**, 🐳 **Docker image**
- 🏛️ Optional **official Google Places API** mode

## 💻 Usage

### Search one place

```bash
geoleads "plumbers in Chicago" -l 50 -o plumbers.xlsx
```

`-l` is how many businesses to keep (up to 120); `-o` is the output file: `.xlsx`, `.csv` or `.json`.

### Skip websites for speed

```bash
geoleads "wedding planners in Bangalore" -l 50 --skip-emails
```

Visiting each website (for emails, social profiles and the audit) is the slow part. Without it, a lead takes about 3 seconds.

### Many cities

Put one city per line in a file and use `[city]` in the query:

```bash
geoleads "gym in [city]" -p cities.txt -l 30 -c 3 -o gyms.xlsx
geoleads "gym in [city]" -p @india-top50 -c 3 -o gyms.xlsx      # built-in list
geoleads lists                                                   # show built-in lists
```

The Excel file gets one sheet per city and a summary sheet.

### Every keyword in every city

```bash
geoleads "[keyword] in [city]" -k keywords.txt -p cities.txt -c 5 --skip-emails -o leads.xlsx
```

Creates `leads_<keyword>.xlsx` for each keyword, with a sheet per city.

### A whole city: grid search

A single Google Maps search stops at about 120 places. Grid search splits the area into cells and searches each one:

```bash
geoleads "restaurants in Pune" --grid 2 -l 120 --skip-emails -o pune-restaurants.csv
```

`--grid 2` means 2 km cells. Smaller cells find more places but take longer. Use `--area "Pune, India"` to set the area yourself.

### One business from its link

```bash
geoleads "https://maps.app.goo.gl/abc123"
```

### Stop, pause and resume

- Press **`p`** to pause and again to resume.
- Press **`Ctrl+C`** to stop: everything found so far is already saved.
- Run **`geoleads resume`** in the same folder to continue an interrupted run.

Running again with the same output file keeps the earlier file as `results.previous.xlsx`. If the file is open in Excel, results go to `results.unlocked-copy.xlsx`.

## 🎯 Lead scoring: who to call first

Every lead gets a **Score** (0–100) and a **Why** column, and the file is sorted best first. Pick the preset that matches what you sell:

| Preset | Ranks highest | Example "Why" |
| :--- | :--- | :--- |
| `general` (default) | Well-rated, reachable businesses | *4.7★, 312 reviews, phone, email* |
| `web-design` | No website, broken website, no HTTPS, not mobile-friendly | *no website, popular business, 148 reviews* |
| `seo` | Has a website but few reviews or a low rating | *only 6 reviews, no opening hours listed* |
| `social-media` | Popular businesses without Instagram or Facebook | *no Instagram, popular business* |

```bash
geoleads "salons in Mumbai" -l 50 --score social-media
geoleads "salons in Mumbai" -l 50 --sort maps        # keep Google's order instead
```

## 🔎 Filters and lists

```bash
geoleads "cafes in Pune" --no-website                 # only without a website
geoleads "cafes in Pune" --website --min-rating 4.2   # with a website, rated 4.2+
geoleads "cafes in Pune" --has-email --exclude-personal-emails
geoleads "cafes in Pune" --new-only                   # skip businesses found before
geoleads "cafes in Pune" --dnc do-not-contact.txt     # skip these phones/emails/domains/names
```

Permanently closed businesses are skipped unless you add `--include-closed`. A do-not-contact list at `~/.geoleads/do-not-contact.txt` is used automatically.

## 📋 Output columns

| Column | Description |
| :--- | :--- |
| Name, Category | Business name and Google category |
| Score, Why | Lead score 0–100 and the reasons |
| Rating, Reviews | Google rating and number of reviews |
| Phone, Phone (Intl), WhatsApp | As shown on Maps, international format, click-to-chat link (mobiles) |
| Email, Email Type, Email Deliverable, All Emails | Best email, role/personal, whether its domain accepts mail, every email found |
| Website, Website Status, HTTPS, Mobile Friendly, Platform | Website and its audit |
| Address, Latitude, Longitude, Google Maps, Place ID | Location |
| Opening Hours, Price, Business Status | Details from Maps |
| Facebook, Instagram, Twitter/X, LinkedIn | Social profiles |
| Message | Your personalised message (with `--message`) |
| Lead Status, Remarks | Dropdown (New, Called, Interested, …) and notes for your team |

CSV adds Keyword and City columns; JSON contains every field.

## 🖥️ Web dashboard

```bash
geoleads ui
```

Opens a page on your computer (http://localhost:4321) with a search form, results appearing live, pause/stop buttons and Excel/CSV/JSON downloads. It only listens on your own computer, never on the network.

## 🤖 Use with Claude and other AI assistants (MCP)

GeoLeads is an [MCP](https://modelcontextprotocol.io) server. Add it to Claude Desktop (*Settings → Developer → Edit config*) or any MCP client:

```json
{
  "mcpServers": {
    "geoleads": { "command": "npx", "args": ["-y", "geoleads", "mcp"] }
  }
}
```

Then ask: *"Find 20 dentists in Jaipur without a website and rank them for a web design pitch."* Tools: `search_google_maps` and `get_place_details`.

## 📦 Use from code

```bash
npm install geoleads
```

```js
const { scrape, exportLeads } = require('geoleads');

const leads = await scrape('dentists in Jaipur', {
  limit: 20,
  filters: { website: false, minRating: 4 },
  score: 'web-design',
  onLead: (lead) => console.log(lead.score, lead.name),
});
await exportLeads(leads, 'dentists.xlsx');
```

TypeScript types are included. Options mirror the command-line flags.

## 🔗 Send leads to your tools

| Destination | How |
| :--- | :--- |
| Any webhook (n8n, Zapier, Make) | `--webhook https://…` — leads are POSTed as JSON, 100 per request |
| Google Sheets | [Apps Script snippet](examples/google-sheets-apps-script.js) + `--webhook` |
| HubSpot | `HUBSPOT_TOKEN=… geoleads … --hubspot` (creates companies) |
| Notion | `NOTION_TOKEN=… geoleads … --notion <database-id>` (columns matched by name) |
| Airtable | `AIRTABLE_TOKEN=… geoleads … --airtable appXXXX/Leads` (columns matched by name) |

Tokens are read from environment variables only, so they never end up in your shell history or files.

## 🐳 Docker

Chromium included, nothing else to install:

```bash
docker run --rm -v "$PWD:/data" ghcr.io/gitnaseem745/geoleads "cafes in Pune" -l 20 -o cafes.xlsx
```

## ⚙️ Options

| Option | Default | Description |
| :--- | :---: | :--- |
| `query` | | What to search: `"dentists in Jaipur"`, `"[keyword] in [city]"`, or a Maps link |
| `-l, --limit` | `10` | Leads to keep per search (max 120) |
| `-o, --output` | `results.xlsx` | Output file: `.xlsx`, `.csv` or `.json` |
| `-p, --params` | | Cities file or built-in list (`@india-top50`); needs `[city]` in the query |
| `-k, --keywords` | | Keywords file; needs `[keyword]` in the query |
| `--grid <km>` / `--area` | | Cover a whole area with a grid of searches |
| `--lang` | `en` | Google Maps language |
| `--places-api` | | Use the official Places API (key in `GOOGLE_PLACES_API_KEY`) |
| `--website` / `--no-website` | | Only with / without a website |
| `--has-phone`, `--has-email` | | Only with a phone / email |
| `--min-rating`, `--min-reviews` | | Minimum rating / review count |
| `--include-closed` | `false` | Keep permanently closed businesses |
| `--new-only` | `false` | Only businesses not found by earlier runs |
| `--dnc <file>` | | Do-not-contact list |
| `--exclude-personal-emails` | `false` | Keep role addresses only (`info@`, `sales@`) |
| `--score` | `general` | `general`, `web-design`, `seo` or `social-media` |
| `--sort` | `score` | `score` or `maps` (Google's order) |
| `--message` | | Message template with `{name}`, `{category}`, `{city}`, `{rating}` … |
| `--country` | auto | Country for phone numbers, e.g. `IN`, `US` |
| `--skip-emails` | `false` | Don't visit websites (faster) |
| `--no-verify-emails` | | Skip the email domain check |
| `--ignore-robots` | | Visit pages even if `robots.txt` disallows them |
| `--webhook`, `--hubspot`, `--notion`, `--airtable` | | [Send leads to your tools](#-send-leads-to-your-tools) |
| `-c, --concurrency` | `1` | Browsers in parallel (max 10) |
| `--fast` | `false` | Shorter delays (more likely to be slowed down) |
| `--headful` | `false` | Show the browser window |
| `--chrome-path` | auto | Use a specific Chrome, Edge, Brave or Chromium |
| `--resume` | `false` | Continue the unfinished run for this output file |
| `-q, --quiet` / `--json-logs` | | Minimal output / JSON lines, for scripts and cron |
| `--config <file>` | | Defaults file (see below) |

Commands: `geoleads resume`, `geoleads ui`, `geoleads mcp`, `geoleads init`, `geoleads lists`, `geoleads --install-browser`.

**Default options:** put them in `.geoleadsrc` (JSON) in your project or home folder — [example](examples/geoleadsrc.json).

## 🔧 Troubleshooting

### Chrome browser errors

*"Could not find Chrome"*, *"Failed to launch the browser process"*, or *"No working Chrome / Chromium browser was found"*.

GeoLeads finds or downloads a browser automatically, so first make sure you have the latest version:

```bash
npm install -g geoleads@latest
```

If the error remains, try these in order:

**1. Download or repair the browser** (about 150 MB)

```bash
geoleads --install-browser
```

**2. Install [Google Chrome](https://www.google.com/chrome/)** the usual way, then run GeoLeads again. It is detected automatically.

**3. Tell GeoLeads where your browser is**

```bash
# Windows
geoleads "cafes in Pune" --chrome-path="C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"

# macOS
geoleads "cafes in Pune" --chrome-path="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

# Linux
geoleads "cafes in Pune" --chrome-path="/usr/bin/google-chrome"
```

To make it permanent, set the `GEOLEADS_CHROME_PATH` environment variable to the same path.

**Specific cases**

| Situation | Fix |
| :--- | :--- |
| Linux: `error while loading shared libraries` | Install Chrome from its `.deb`, which adds the missing libraries: `wget https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb && sudo apt install ./google-chrome-stable_current_amd64.deb` |
| Raspberry Pi or other ARM Linux | No download exists for ARM. Run `sudo apt install chromium` |
| Docker | Use the [GeoLeads image](#-docker), or add `chromium` to your image |
| Office or school network blocks the download | Set `HTTPS_PROXY`, or install Chrome manually (step 2) |
| No space or no permission in your home folder | Set `PUPPETEER_CACHE_DIR` to another folder |
| Antivirus removes Chrome | Allow the `.cache/puppeteer` folder in your home folder, then repeat step 1 |

### Few or no results

- Check the query on google.com/maps first: GeoLeads sees what Maps shows.
- Filters may remove results: the run ends with *"Skipped: … filtered out"*.
- If Google slows you down, GeoLeads waits and continues more slowly. Avoid `--fast` and high `-c` values, or use `--places-api`.
- Watch what happens with `--headful`.

Still stuck? [Open an issue](https://github.com/Gitnaseem745/geoleads-cli/issues/new/choose) with your operating system, `node -v` and the error message.

## ❓ FAQ

**Is GeoLeads free?**
Yes. It is open source under the MIT license, with no limits or accounts. The optional Places API mode is billed by Google.

**Do I need a Google Maps API key?**
No. GeoLeads reads Google Maps like a browser does. A key is only needed for the optional `--places-api` mode.

**How do I extract emails from Google Maps?**
Google Maps does not show emails. GeoLeads visits each business website (home page, then the contact page) to find them, and checks that the email domain accepts mail.

**How many results can I get?**
Up to about 120 per search — Google's own limit. For more, search several cities (`-p`) or cover a city with `--grid`.

**How do I export Google Maps results to Excel or Google Sheets?**
Excel is the default output. For Google Sheets, open the `.xlsx` or `.csv` file there, or send results directly with the [Apps Script webhook](examples/google-sheets-apps-script.js).

**Does it work outside India?**
Yes, anywhere Google Maps works. Use `--lang` for the Maps language and `--country` if phone numbers are not recognised.

**How is GeoLeads different from paid Google Maps scrapers?**

| | GeoLeads | Typical paid cloud scrapers |
| :--- | :--- | :--- |
| Price | Free | Pay per result or monthly plan |
| Where it runs | Your computer | Their servers |
| Your leads | Stay with you | Processed by a third party |
| Lead scoring and website audit | Included | Rare |
| Source code | Open (MIT) | Closed |
| Setup | `npm install -g geoleads` | Account and credits |

## ⚖️ Responsible use

GeoLeads collects publicly listed business information. It respects `robots.txt` on business websites, slows down when Google asks, and never bypasses CAPTCHAs.

You are responsible for how you use it: scraping may conflict with Google's Terms of Service — use `--places-api` if you need to stay within them — and contacting businesses is subject to laws such as GDPR, CAN-SPAM and local telemarketing rules. Use `--exclude-personal-emails` and a do-not-contact list to stay on the safe side. The authors accept no liability for misuse.

## 🤝 Contributing

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). Ideas: a city list for your country, a website platform signature, or a recipe in [examples](examples/README.md). Planned work is in [Future_Features.md](Future_Features.md), and changes in the [CHANGELOG](CHANGELOG.md).

If GeoLeads saves you time, please ⭐ **star the repository** — it helps others find it.

## 📄 License

MIT — see [LICENSE](LICENSE).

<p align="center"><i>Built by <a href="https://github.com/Gitnaseem745">Naseem Ansari</a>.</i></p>
