# GeoLeads recipes

Ready-to-run commands for common jobs. Replace the place and business type with yours.

## Web designers: shops without a website

```bash
geoleads "boutiques in Jaipur" -l 50 --no-website --score web-design -o no-website.xlsx
```

Businesses with a broken, insecure or non-mobile website are worth a call too:

```bash
geoleads "restaurants in Pune" -l 50 --website --score web-design -o redesign.xlsx
```

The **Why** column gives the opening line: *"website broken (HTTP 500), popular business"*.

## SEO agencies: good businesses with few reviews

```bash
geoleads "dentists in Austin, TX" -l 60 --score seo --min-rating 4 -o seo-leads.xlsx
```

## Social media managers: no Instagram yet

```bash
geoleads "cafes in Dubai" -l 40 --score social-media -o social.xlsx
```

## Cold email: verified role addresses only

```bash
geoleads "accountants in London" -l 50 --has-email --exclude-personal-emails -o email-list.csv
```

## Personalised WhatsApp messages

```bash
geoleads "gyms in Lucknow" -l 30 --has-phone \
  --message "Hi {name}, I saw your {category} has {reviews} reviews on Google. Can I show you an idea?"
```

Open the file: each mobile number has a click-to-chat **WhatsApp** link and a ready **Message**.

## A whole country

```bash
geoleads "interior designers in [city]" -p @india-top50 -c 3 --skip-emails -o interior.xlsx
```

Built-in lists: `geoleads lists`.

## Every business in a city, not just the first 120

```bash
geoleads "pharmacies in Pune" --grid 2 -l 120 --skip-emails -o all-pharmacies.csv
```

## Only new businesses, every week

```bash
geoleads "restaurants in Bangalore" -l 100 --new-only -o new-this-week.xlsx
```

New openings are the warmest leads: they still need a website, signage and suppliers. Schedule it with cron or Windows Task Scheduler.

## Many keywords × many cities

```bash
geoleads "[keyword] in [city]" -k keywords.txt -p cities.txt -c 3 -o leads.xlsx
```

One file per keyword, one sheet per city, and a summary sheet. See [keywords.txt](keywords.txt) and [cities.txt](cities.txt).

## Send leads to your tools

| Tool | How |
| :--- | :--- |
| Google Sheets | [google-sheets-apps-script.js](google-sheets-apps-script.js), then `--webhook <url>` |
| n8n, Zapier, Make | `--webhook <url>` |
| HubSpot | `HUBSPOT_TOKEN=... geoleads ... --hubspot` |
| Notion | `NOTION_TOKEN=... geoleads ... --notion <database id>` |
| Airtable | `AIRTABLE_TOKEN=... geoleads ... --airtable appXXXX/Leads` |

## Use from code or AI assistants

- [library-usage.js](library-usage.js): `const { scrape } = require('geoleads')`
- [claude-desktop-config.json](claude-desktop-config.json): add GeoLeads to Claude Desktop, then ask *"find 20 dentists in Jaipur without a website"*

## Defaults and do-not-contact list

- Copy [geoleadsrc.json](geoleadsrc.json) to `.geoleadsrc` in your project or home folder to set default options.
- Copy [do-not-contact.txt](do-not-contact.txt) to `~/.geoleads/do-not-contact.txt` to skip those businesses in every run.
