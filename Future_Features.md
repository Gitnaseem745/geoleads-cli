# Future Features

The first roadmap shipped in **v2.0.0** — see the [CHANGELOG](CHANGELOG.md). This page tracks what is left from it and the next ideas, from big to small.
Effort: **S** = up to a day, **M** = a few days, **L** = a week or more.

## Left from the first roadmap

| Item | Status |
| :--- | :--- |
| `good first issue` labels | Needs creating on GitHub; the small ideas below are a ready supply |
| Lead history in SQLite | Shipped as a JSON file instead, to avoid a native dependency that can fail to install |
| Demo GIF | Shipped as an animated SVG (`public/demo.svg`); a real screen recording would still help |

## Next big features

### 1. Documentation website (M)

A GitHub Pages site with one page per use case ("Find businesses without a website", "Export Google Maps to Excel"). Each page can rank on Google for its own search, which a single README cannot.

### 2. Review insights (M)

Collect the latest reviews and summarise complaints and praise ("slow service", "great staff"). Gives sellers a sharper opening line than the rating alone.

### 3. Proxy support (S)

`--proxy http://…` or a proxy list, rotated per browser, for large runs.

### 4. Scheduled runs (M)

`geoleads schedule "dentists in Jaipur" --every monday --new-only --webhook …`: weekly new leads, delivered, without cron.

### 5. Team mode (L)

A shared history and do-not-contact list (a file on a shared drive, or a small server), so several people never call the same business twice.

## Next small features

| Idea | Why |
| :--- | :--- |
| Detect closed businesses in other languages | Only English "Permanently closed" is recognised |
| More city lists | Germany, France, Brazil, Indonesia, Nigeria, … |
| More platform signatures | Better website audit |
| Email patterns | Guess `firstname@domain` when no email is published, marked as unverified |
| `--max-total` | Stop a grid or bulk run after N leads in total |
| Excel charts on the summary sheet | Leads per city at a glance |
| Dashboard history | Reopen earlier runs in `geoleads ui` |
| Phone type column | Mobile or landline, already known from the WhatsApp check |

## Growing the project

- Record a short screen video for the README and social posts.
- Create `good first issue` labels and issues from the small ideas above.
- Write launch posts (Reddit r/webdev, r/sales, Product Hunt, Hacker News "Show HN", dev.to) linking to the recipes.
- Ask early users for a quote or a star.
