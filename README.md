<div align="center">

<img src="./public/assets/mark.svg" alt="" width="72" height="72" />

# Crash Monitor

*Real-time capture, storage and analysis of the Stake.com, Shuffle.com, Roobet.com and Goated.com Crash feeds.*

[![Node.js](https://img.shields.io/badge/node-%3E%3D22.12-339933?style=flat-square&logo=node.js&logoColor=white)](https://nodejs.org)
[![Puppeteer](https://img.shields.io/badge/capture-Puppeteer%20%2B%20CDP-40B5A4?style=flat-square&logo=puppeteer&logoColor=white)](https://pptr.dev)
[![SQLite](https://img.shields.io/badge/storage-SQLite%20WAL-003B57?style=flat-square&logo=sqlite&logoColor=white)](https://sqlite.org)
[![Docker](https://img.shields.io/badge/docker-ready-2496ED?style=flat-square&logo=docker&logoColor=white)](./DOCKER.md)
[![Dataset](https://img.shields.io/badge/dataset-1.73M%20rounds-8b5cf6?style=flat-square)](#public-dataset)
[![License](https://img.shields.io/badge/license-Apache%202.0-blue?style=flat-square)](./LICENSE)

[Features](#features) • [Getting started](#getting-started) • [Configuration](#configuration) • [Dashboards](#dashboards) • [Public dataset](#public-dataset) • [Monthly archives](#monthly-archives) • [API](#api) • [How it works](#how-it-works) • [Reliability](#reliability) • [Deployment](#deployment) • [Troubleshooting](#troubleshooting)

<img src="./docs/live.webp" alt="Live dashboard for Stake.com: a round in progress at 2.54x, the temperature gauge reading Regular, the cold streak watch at 2 of 16, round statistics with trend lines, the multiplier distribution and a grid of recent rounds" width="900" />

</div>

## Overview

Crash Monitor opens each site's Crash page in a headless browser, reads the live WebSocket stream through the Chrome DevTools Protocol, writes every finished round to SQLite, and serves two dashboards on top: a live view and a period-windowed analytics view, each with one tab per site.

Every site is fully independent, with its own browser, database, streak counters and stall watchdog, so one site going down never disturbs the others' archives.

The monthly exports are committed to this repository, which makes it an open [dataset](#public-dataset) of 1.7 million rounds as well as a tool.

> [!NOTE]
> This tool is **read-only**. It observes public crash feeds without placing bets, clicking, or otherwise interacting with the pages. It is intended for statistical analysis, research and learning.

## Features

- **Four sites, one process**: each site runs in its own browser and writes to its own database. Track all of them or [pick the ones you want](#choosing-which-sites-to-track) with one setting. Adding a fifth is [one entry in `lib/sites.js`](#adding-a-site).
- **Network-level capture**: Puppeteer and CDP (`Network.webSocketFrameReceived`) tap each feed directly, and four different wire formats are normalized to one event shape.
- **SQLite persistence**: every round is stored through `better-sqlite3` in WAL mode, with an indexed millisecond timestamp for fast time-window queries.
- **Live dashboard**: multiplier ticker, round statistics with trend lines over a selectable window, streak counters, a recent-rounds grid and list, a cold / regular / hot temperature gauge and a cold streak watch. It works on phones too.
- **Analytics dashboard**: volume, mean, percentiles, distribution, rare-event gaps and top multipliers over any window from `1h` to `all`.
- **Monthly archives**: `dump-monthly.sh` exports per-month CSV and JSON stats for every site, ready for cron.
- **Notifications**: console, Telegram and desktop alerts for instant crashes (`< 1.01x`) and 1000x+ rounds, labelled by site.
- **Built to run unattended**: per-site browser relaunch, a [stall watchdog](#stall-watchdog) for silent feed outages, scheduled browser recycling, and `/api/health` for external probes.
- **Self-contained**: fonts, icons and Chart.js are served from `public/assets/`, so the dashboards load without any CDN.
- **Deployable**: ships with a systemd unit template and a Docker Compose setup with a persistent volume.

### Supported sites

| Site | Feed | Multiplier precision | Round ID | Database | Archive |
|---|---|---|---|---|---|
| **Stake.com** | GraphQL subscription (JSON) | Full float | UUID | `crash_results.db` | [`db-archives/`](./db-archives) |
| **Shuffle.com** | GraphQL subscription (JSON) | 2 decimals | Integer | `shuffle_crash_results.db` | [`db-archives-shuffle/`](./db-archives-shuffle) |
| **Roobet.com** | Socket.IO, packed binary | 2 decimals (integer hundredths) | Mongo ObjectId | `roobet_crash_results.db` | [`db-archives-roobet/`](./db-archives-roobet) |
| **Goated.com** | JSON on a dedicated socket | Full float | Integer | `goated_crash_results.db` | [`db-archives-goated/`](./db-archives-goated) |

## Getting started

### Prerequisites

- **Node.js 22.12+** (the floor set by Puppeteer 25, declared in `engines`)
- A Chromium that can launch. Puppeteer downloads its own; on Linux a few shared libraries may be missing (see [Troubleshooting](#troubleshooting))
- About **2 GB of RAM** with all four sites tracked, since each one runs its own headless Chromium. [Tracking fewer sites](#choosing-which-sites-to-track) costs about 500 MB each

Or just **Docker**, if you would rather install nothing else.

### Run locally

```bash
git clone https://github.com/sebbourgeois/crash-monitor.git
cd crash-monitor
npm install
cp .env.example .env       # every variable is optional
npm start
```

Then open:

- <http://localhost:3000> for the live dashboard
- <http://localhost:3000/analytics.html> for the analytics dashboard

Each tab starts filling once its page has loaded and the first round ends. All four sites are tracked by default; set `SITES` in `.env` to [track only some of them](#choosing-which-sites-to-track).

> [!TIP]
> There is no build step, test suite or linter. `node capture.js` is the entire runtime.

### Run with Docker

```bash
cp .env.example .env       # optional
docker compose up -d --build
docker compose logs -f crash-monitor
```

The image uses Debian's `chromium` package instead of a Chrome download, runs as a non-root user, and keeps the databases on a named volume so they survive rebuilds. Volume migration and container troubleshooting are covered in [`DOCKER.md`](./DOCKER.md).

> [!NOTE]
> Compose only passes the variables listed under `environment:` in `docker-compose.yml` into the container: the port, `SITES`, the site toggles and the Telegram settings. To tune the watchdog, the browser recycle or the dashboard indicators under Docker, add those variables to that block.

## Configuration

All configuration is through environment variables. A `.env` file in the project root is loaded automatically, and every variable is optional.

**General**

| Variable | Default | Description |
|---|---|---|
| `PORT` | `3000` | HTTP and WebSocket port |
| `DASHBOARD_ENABLED` | `true` | `false` runs a capture-only daemon: no web server, no WebSocket, no API |

**Sites**

| Variable | Default | Description |
|---|---|---|
| `SITES` | `all` | Which casinos to track: `all`, `none`, or a list of keys such as `stake,roobet` (see [Choosing which sites to track](#choosing-which-sites-to-track)) |
| `STAKE_ENABLED`<br>`SHUFFLE_ENABLED`<br>`ROOBET_ENABLED`<br>`GOATED_ENABLED` | `true` | Per-site switch. `false` has the same effect as leaving that site out of `SITES` |
| `DB_PATH` | `crash_results.db` | Stake's SQLite file |
| `SHUFFLE_DB_PATH` | `shuffle_crash_results.db` | Shuffle's SQLite file |
| `ROOBET_DB_PATH` | `roobet_crash_results.db` | Roobet's SQLite file |
| `GOATED_DB_PATH` | `goated_crash_results.db` | Goated's SQLite file |

**Notifications**

| Variable | Default | Description |
|---|---|---|
| `TELEGRAM_ENABLED` | `false` | Send critical alerts to Telegram: instant crashes, 1000x+ rounds and unresolved stalls |
| `TELEGRAM_BOT_TOKEN` | | Bot token from [@BotFather](https://t.me/BotFather) |
| `TELEGRAM_CHAT_ID` | | Chat that receives the alerts |
| `TELEGRAM_SITES` | `all` | Sites allowed to push to Telegram: `all`, `none`, or a list such as `stake,shuffle`. Console and desktop alerts are unaffected |
| `DESKTOP_NOTIFICATIONS_ENABLED` | `false` | Native desktop alerts through `node-notifier` |

**Reliability**

| Variable | Default | Description |
|---|---|---|
| `WATCHDOG_ENABLED` | `true` | Stall watchdog (see [Reliability](#reliability)) |
| `WATCHDOG_STALE_MS` | `180000` | Time without a new result before a site counts as stalled |
| `WATCHDOG_CHECK_MS` | `30000` | How often staleness is checked |
| `BROWSER_RECYCLE_MS` | `21600000` | Relaunch each site's browser this often (6 h). `0` disables |

**Dashboard indicators**

| Variable | Default | Description |
|---|---|---|
| `TEMPERATURE_WINDOW` | `300` | Rounds compared against the all-time baseline by the temperature gauge (minimum 50) |
| `STREAK_UNDER_X` | `2.2` | Cold streak watch: a run is consecutive rounds that ended under this multiplier |
| `STREAK_MIN_LEN` | `16` | Cold streak watch: run length that counts as an event (minimum 2) |

> [!IMPORTANT]
> Give every site its own database file. Two sites pointed at one file, or two `capture.js` processes on the same file, will silently drop rows and desync the streak counters.

> [!TIP]
> To find your `TELEGRAM_CHAT_ID`, message your bot, open `https://api.telegram.org/bot<TOKEN>/getUpdates` and copy the `chat.id` field.

### Choosing which sites to track

`SITES` selects the casinos to capture. It defaults to `all`:

```ini
SITES=all              # every site (default)
SITES=stake,roobet     # only these two
SITES=none             # capture nothing, just serve what is already archived
```

The keys are `stake`, `shuffle`, `roobet` and `goated`, in any order and any case. An unknown key is ignored with a warning in the log, and a `Capturing: stake, roobet` line at startup confirms the selection.

A site that is left out gets no browser and no watchdog. Its tab stays in the dashboards, marked with a red dot, and keeps serving whatever that site has already archived. `/api/sites` and `/api/health` report it with `enabled: false`, and it never counts as stale.

The per-site `*_ENABLED` flags do the same thing one site at a time, and both must allow a site for it to be captured: `SITES=stake,roobet` with `ROOBET_ENABLED=false` tracks Stake only.

## Dashboards

Both pages share a **Stake.com / Shuffle.com / Roobet.com / Goated.com** tab bar. The selected site is mirrored into `?site=` and remembered locally, so it survives a reload, follows you between the two pages, and can be shared as a link (`/?site=roobet`). Every site streams over one WebSocket, so switching tabs is instant and background tabs keep updating.

### Live (`/`)

- Live multiplier with round status, the previous result and a fullscreen view on supported browsers
- Average, median, maximum and multiplier distribution for the last 50, 100, 500 or 1,000 rounds. The trend lines group consecutive rounds from oldest to newest on a logarithmic scale.
- Streak counters: rounds since the last `< 1.01x`, the last `1000x+`, and the last back-to-back `< 1.01x`
- Colour-coded grid of recent results with a list view for timestamps and game IDs. Sound alerts are optional for instant crashes, 100x+ and 1000x+ rounds.
- **Temperature gauge**: labels the current stretch `COLD`, `REGULAR` or `HOT`. It takes the last `TEMPERATURE_WINDOW` rounds (about two hours), measures the share that ended under 2x, and scores it as a z-score against that site's own all-time share. Past ±2σ the label flips to `COLD` (more early crashes than usual) or `HOT` (fewer).
- **Cold streak watch**: the current run of rounds under `STREAK_UNDER_X`, the site's record, how many runs of `STREAK_MIN_LEN` or more the archive holds, and the odds of one starting in the next hour, day or week.

Use the information buttons on Temperature and Cold streak to see the baseline, historical records and odds.

<div align="center">
<img src="./docs/streak-odds.webp" alt="Cold streak odds dialog: the current run, the chance of a 16+ round streak starting in the next hour, 24 hours and 7 days, and the record streak" width="440" />
&nbsp;&nbsp;
<img src="./docs/mobile.webp" alt="Live dashboard for Roobet.com on a phone: the multiplier at 1.81x, the temperature gauge and the cold streak watch stacked in one column" width="260" />
</div>

> [!NOTE]
> Both indicators describe the past, not the future. An unchanged game crosses ±2σ about 5% of the time, and the streak odds treat every round as an independent draw, so they are the same whenever the last run happened. On Stake, a run of 16+ rounds under 2.2x comes up about once a fortnight.

### Analytics (`/analytics.html`)

<div align="center">
<img src="./docs/analytics.webp" alt="Analytics dashboard for Stake.com over one month: overview cards, multiplier distribution, rare events, daily charts for rounds, average multiplier, 1,000x+ rounds and instant crashes, and the top 10 multipliers" width="900" />
</div>

- Period selector: `1h`, `3h`, `12h`, `1d`, `1w`, `1m`, `3m`, `6m`, `all`
- Overview cards: total rounds, days covered, rounds per day, mean, median, p90, p99, highest
- Rare events: count, average gap and longest gap for `< 1.01x` and `1000x+` rounds, the current gap since the last `1000x+`, and the number of back-to-back `< 1.01x`
- Charts for tier distribution, volume, mean multiplier, 1000x+ and instant crashes, bucketed hourly or daily depending on the window
- Top 10 multipliers with timestamps and game IDs

### Multiplier tiers

The same five tiers are used by the dashboards, the analytics API and the archive summaries.

| Tier | Range | Meaning |
|---|---|---|
| Red | `< 1.01x` | Instant crash |
| Orange | `1.01x – 1.99x` | Low |
| Green | `2x – 99.99x` | Standard |
| Purple | `100x – 999.99x` | High |
| Turquoise | `≥ 1000x` | Moon shot |

Multipliers are **truncated** to two decimals for display, matching Stake's own UI: a captured `1.0089275` renders as `1.00x`, not `1.01x`. The database always keeps what the site sent.

## Public dataset

The `.db` files are gitignored, but the monthly archives are committed. Clone or fork the repository and you get every archived round without running the capture yourself.

| Site | Archive | Since | Rounds | Mean | Max | Instant crash % |
|---|---|---|---:|---:|---:|---:|
| **Stake** | [`db-archives/`](./db-archives) | `2026-01-16` | 867,177 | 20.33x | 5,080,069x | 1.96 % |
| **Shuffle** | [`db-archives-shuffle/`](./db-archives-shuffle) | `2026-08-15` | 332,871 | 17.60x | 763,927x | 1.99 % |
| **Roobet** | [`db-archives-roobet/`](./db-archives-roobet) | `2026-09-01` | 323,484 | 60.74x | 16,487,036x | 4.97 % |
| **Goated** | [`db-archives-goated/`](./db-archives-goated) | `2026-09-30` | 203,475 | 11.94x | 66,555x | 2.00 % |
| **Total** | | | **1,727,007** | | | |

Figures are as of the November 2026 dump. A mean is dominated by a handful of extreme rounds, so compare sites on the median (close to 2x everywhere) rather than on it. Roobet's mean is the clearest case: one 16.5-million-x round in September 2026 accounts for most of it, and every month since has averaged under 10x. Stake's single 5.08-million-x round in November 2026 lifted that month's mean to 76x against a median of 1.97x.

<details>
<summary><b>Month by month</b></summary>

<br>

**Stake**

| Month | Rounds | Days with data | Mean | Median | Max | Instant crash % |
|---|---:|---:|---:|---:|---:|---:|
| `2026-01` | 43,597 | 16 | 12.50x | 1.97x | 40,015x | 1.94 % |
| `2026-02` | 84,786 | 28 | 11.96x | 1.99x | 61,866x | 1.82 % |
| `2026-03` | 78,677 | 28 | 12.51x | 1.99x | 48,465x | 1.90 % |
| `2026-04` | 53,208 | 20 | 11.00x | 1.97x | 47,670x | 2.00 % |
| `2026-05` | 54,312 | 18 | 11.69x | 1.99x | 38,891x | 1.96 % |
| `2026-06` | 91,544 | 30 | 17.06x | 1.99x | 399,026x | 1.97 % |
| `2026-07` | 93,854 | 31 | 13.74x | 1.99x | 116,772x | 2.07 % |
| `2026-08` | 88,325 | 30 | 14.37x | 1.97x | 396,866x | 1.94 % |
| `2026-09` | 92,120 | 30 | 13.89x | 1.97x | 144,332x | 1.99 % |
| `2026-10` | 94,759 | 31 | 15.45x | 1.97x | 303,045x | 1.94 % |
| `2026-11` | 91,995 | 30 | 76.13x | 1.97x | 5,080,069x | 2.05 % |

**Shuffle**

| Month | Rounds | Days with data | Mean | Median | Max | Instant crash % |
|---|---:|---:|---:|---:|---:|---:|
| `2026-08` | 50,789 | 17 | 11.43x | 1.97x | 25,956x | 2.06 % |
| `2026-09` | 91,526 | 30 | 18.65x | 1.97x | 763,927x | 1.94 % |
| `2026-10` | 96,653 | 31 | 13.51x | 1.97x | 99,899x | 2.02 % |
| `2026-11` | 93,903 | 30 | 24.12x | 1.97x | 632,458x | 1.96 % |

**Roobet**

| Month | Rounds | Days with data | Mean | Median | Max | Instant crash % |
|---|---:|---:|---:|---:|---:|---:|
| `2026-09` | 105,583 | 30 | 166.48x | 1.90x | 16,487,036x | 4.95 % |
| `2026-10` | 110,741 | 31 | 9.43x | 1.90x | 67,630x | 4.88 % |
| `2026-11` | 107,160 | 30 | 9.58x | 1.90x | 27,545x | 5.07 % |

**Goated**

| Month | Rounds | Days with data | Mean | Median | Max | Instant crash % |
|---|---:|---:|---:|---:|---:|---:|
| `2026-09` | 1,420 | 1 | 41.68x | 2.08x | 45,722x | 1.76 % |
| `2026-10` | 102,191 | 31 | 10.95x | 1.99x | 39,990x | 2.00 % |
| `2026-11` | 99,864 | 30 | 12.54x | 1.98x | 66,555x | 2.00 % |

</details>

The archive is about 190 MB of CSV. Gaps within a month are capture downtime, not missing rounds in the game itself. Each summary's `coverage.largestGapSeconds` and `resultsPerDay` show where they are.

### Getting the data

```bash
# Everything, without the git history
git clone --depth 1 https://github.com/sebbourgeois/crash-monitor.git

# Archives only, without the app
git clone --depth 1 --filter=blob:none --sparse \
  https://github.com/sebbourgeois/crash-monitor.git
cd crash-monitor
git sparse-checkout set db-archives db-archives-shuffle db-archives-roobet db-archives-goated

# A single month, straight over HTTP
curl -O https://raw.githubusercontent.com/sebbourgeois/crash-monitor/master/db-archives/crash_2026-11.csv
```

### What's in it

Every site's directory has the same layout:

| File | Contents |
|---|---|
| `crash_YYYY-MM.csv` | One row per round: `gameId`, `multiplier`, `timestamp`, `ts_ms`, `iso_utc`, `gamesSinceLast1x`, `gamesSinceLast1000x`, `gamesSinceDouble1x` |
| `crash_YYYY-MM.summary.json` | Stats for that month: count, min, mean, median, p25 to p99, max, tier distribution, cumulative counts at ≥ 1.01 / 2 / 5 / 10 / 50 / 100 / 1000x, rounds per day, coverage, top multipliers |
| `index.csv` | One line per month |
| `summary.json` | Every month's summary plus `totalRows` |

`timestamp` is stored as the site sent it, which for Stake is an HTTP-style date string (`Tue, 01 Sep 2026 00:00:12 GMT`). Use `ts_ms` (epoch milliseconds) or `iso_utc` for anything that sorts or parses. `gameId` is unique within one site only.

```python
import pandas as pd

df = pd.read_csv("db-archives/crash_2026-11.csv", parse_dates=["iso_utc"])
print(df.multiplier.describe(), (df.multiplier < 1.01).mean())
```

> [!NOTE]
> The archive is provided as-is for research and learning. Past rounds say nothing about future ones, and this dataset is not a betting strategy. Code and archives share the same terms, the [Apache License 2.0](./LICENSE): keep the [`NOTICE`](./NOTICE) file when you redistribute, and a visible link back to this repository is appreciated if you publish a fork or build on the data.

## Monthly archives

`dump-monthly.sh` exports each site's database into one CSV and one stats file per calendar month (UTC), each site in its own directory. It opens the databases read-only, so it is safe to run while capture is live.

```bash
./dump-monthly.sh                   # every site that has a database, every month
./dump-monthly.sh -s shuffle        # one site
./dump-monthly.sh -m 2026-10 -z     # one month for every site, gzipped
./dump-monthly.sh -s stake -d other.db -o /mnt/backup
```

| Option | Default | Description |
|---|---|---|
| `-s SITE` | Every site with a database on disk | `stake`, `shuffle`, `roobet` or `goated`. Repeatable |
| `-d DB` | The site's own database | Path to the SQLite file. Needs a single `-s` |
| `-o OUTDIR` | The site's own archive directory | Output directory. Needs a single `-s` |
| `-m YYYY-MM` | Every month | Only this month. Repeatable |
| `-z` | Off | Gzip the generated CSVs |
| `-h` | | Show help |

Re-running overwrites: previously generated files are removed first, so stale months never linger. With `-m` only the selected months are touched, and the roll-ups are rebuilt from every summary in the output directory. A site whose dump fails does not stop the others; the run finishes the rest, then exits non-zero and names what failed.

### Scheduling with cron

`dump-last-month.sh` resolves the previous calendar month and passes it to `dump-monthly.sh`. It covers every site that has a database, so one line is enough:

```cron
5 0 1 * * /path/to/crash-monitor/dump-last-month.sh >> /path/to/crash-monitor/dump-monthly.log 2>&1
```

Backfill with `MONTH=2026-03 ./dump-last-month.sh`. Extra flags are passed through, for example `./dump-last-month.sh -z`.

Refreshing a fork's archives is then two commands:

```bash
./dump-last-month.sh
git add db-archives*/ && git commit -m "Archive $(date -u -d 'last month' +%Y-%m)"
```

> [!IMPORTANT]
> The script needs a Node that can load the compiled `better-sqlite3` binding. It tries `$NODE_BIN`, then `PATH`, then any nvm-installed versions, and uses the first that works. If none do, run `npm rebuild better-sqlite3` or set `NODE_BIN=/path/to/node`.

## API

The monitor exposes a small HTTP and WebSocket surface, used by the bundled dashboards. Everything is scoped by a site key: `stake`, `shuffle`, `roobet` or `goated`.

| Endpoint | Description |
|---|---|
| `GET /api/sites` | `[{ key, label, tab, url, enabled }]`, the source of the tab bar |
| `GET /api/analytics?site=<key>&period=<period>` | Aggregates for one site over `1h`, `3h`, `12h`, `1d`, `1w`, `1m`, `3m`, `6m` or `all`. `site` defaults to `stake` and `period` to `all`; an unknown site returns `400` |
| `GET /api/health` | `200` while every enabled site is fresh, `503` once any of them passes its staleness window |
| `ws://<host>:<port>/` | Live stream for every site. Each message carries its `site` |

`/api/health` reports each site separately. The top-level `staleSeconds` is the worst enabled site's:

```jsonc
{
  "ok": true, "staleSeconds": 22, "thresholdSeconds": 180,
  "watchdogEnabled": true, "uptimeSeconds": 487,
  "sites": {
    "stake":   { "ok": true, "enabled": true, "staleSeconds":  6, "lastResultMs": 1790778064156, "staleStrikes": 0 },
    "shuffle": { "ok": true, "enabled": true, "staleSeconds":  6, "lastResultMs": 1790778063772, "staleStrikes": 0 },
    "roobet":  { "ok": true, "enabled": true, "staleSeconds": 12, "lastResultMs": 1790778057570, "staleStrikes": 0 },
    "goated":  { "ok": true, "enabled": true, "staleSeconds": 22, "lastResultMs": 1790778047638, "staleStrikes": 0 }
  }
}
```

<details>
<summary><b>WebSocket messages</b></summary>

<br>

There are three message shapes, all JSON:

```jsonc
// 1. On connect, one per site: the last 1000 results and the current indicators
{ "type": "history", "site": "shuffle", "results": [ ... ], "streaks": { ... }, "temperature": { ... }, "streakOdds": { ... } }

// 2. Live state, once per site on connect and then on every frame (starting / start / in_progress / crash)
{ "type": "live", "site": "stake", "state": { "status": "in_progress", "multiplier": 1.42, "gameId": "..." } }

// 3. A persisted round, with both indicators recomputed to include it
{ "type": "result", "site": "stake", "result": { "gameId": "...", "multiplier": 7.31, "timestamp": "...", "ts_ms": 1790778064156, ... }, "temperature": { ... }, "streakOdds": { ... } }
```

`temperature` is `null` until the site has archived at least twice `TEMPERATURE_WINDOW` rounds:

```jsonc
{
  "window": 300, "label": "cold",          // "cold" | "regular" | "hot"
  "z": 2.04, "threshold": 2,               // z-score of the under-2x share; |z| >= threshold flips the label
  "pctLt2": 56.3, "instants": 7, "expectedInstants": 5.9,
  "baseline": { "total": 612563, "pctLt2": 50.4, "pctInstant": 1.95 }
}
```

`streakOdds` is `null` until the site has archived 1000 rounds:

```jsonc
{
  "threshold": 2.2, "minLen": 16,
  "current": 3, "longest": 19, "count": 13,                      // current run, record run, runs that reached minLen
  "last": { "len": 19, "startMs": 1788..., "endMs": 1788... },   // latest run that reached minLen, or null
  "total": 617565, "pUnder": 0.5496,                             // rounds archived; all-time share under the threshold
  "perRound": 3.12e-5, "reach": 0.0003,                          // P(a round starts a minLen+ run); P(current run reaches minLen)
  "roundsPerDay": 3053, "coveredDays": 202.3, "observedPerDay": 0.064,
  "odds": { "hour": 0.004, "day": 0.091, "week": 0.487 }         // P(at least one run starts in the window)
}
```

</details>

## How it works

```mermaid
flowchart LR
    subgraph site["One pipeline per site, fully isolated"]
        direction LR
        page["Crash page<br/>headless Chromium"] -- "CDP<br/>webSocketFrameReceived" --> parse["parseFrame()<br/>lib/sites.js"]
        parse --> mon["Monitor<br/>lib/monitor.js"]
        mon -- "crash rounds only" --> db[("SQLite<br/>lib/store.js")]
    end
    mon -- "live + result<br/>WebSocket" --> ui["Dashboards<br/>public/"]
    db -- "/api/analytics" --> ui
    db -- "dump-monthly.sh" --> csv["Monthly CSV + JSON<br/>db-archives*/"]
```

1. For each site, Puppeteer launches headless Chromium and loads that site's crash page.
2. A CDP session subscribes to `Network.webSocketFrameReceived`. This happens **after** navigation, because enabling `Network` on `about:blank` and then navigating makes Chrome stop delivering frames to that session.
3. The site's `parseFrame()` turns each raw frame into `{ status, gameId, multiplier, timestamp }`. Stake and Shuffle send GraphQL JSON, Goated plain JSON, and Roobet packed binary Socket.IO payloads. This is the only place those differences live.
4. Live state is broadcast for every status. **Only `crash` is persisted**, deduplicated by `gameId`.
5. Express serves `public/` and the API, and the `ws` server pushes site-tagged updates over the same HTTP server.
6. Streak counters, the temperature baseline and the streak state are seeded from each database at startup, so they survive restarts.

### Project structure

| File | Role |
|---|---|
| `capture.js` | Wiring: builds one monitor per site, serves the API and WebSocket, owns the watchdog ladder, notifications and shutdown |
| `lib/sites.js` | Everything site-specific: page URL, env var names and the frame parser |
| `lib/store.js` | One SQLite file: schema, migration, history, analytics, temperature and streak odds |
| `lib/monitor.js` | One site's capture loop: browser, retry, recycle, streaks, dedupe, staleness clock |
| `public/` | Both dashboards. `site-tabs.js` and `dashboard.js` are shared between them, and `assets/` holds the self-hosted font, icons, illustration and Chart.js (sources in [`docs/dashboard-assets.md`](./docs/dashboard-assets.md)) |
| `dump-monthly.sh`, `dump-last-month.sh` | Monthly archive export and its cron entry point |
| `db-archives*/` | The committed monthly archives, one directory per site |
| `stake-crash.service.example`, `Dockerfile`, `docker-compose.yml` | Deployment templates |

### Data model

Every site uses the same schema in its own file:

```sql
CREATE TABLE crash_results (
  gameId               TEXT    PRIMARY KEY,    -- dedupe boundary, unique within one site
  multiplier           REAL    NOT NULL,
  timestamp            TEXT    NOT NULL,       -- as sent by the site, or the receive time
  ts_ms                INTEGER,                -- epoch ms, indexed (idx_ts_ms)
  gamesSinceLast1x     INTEGER,
  gamesSinceLast1000x  INTEGER,
  gamesSinceDouble1x   INTEGER
);
```

Because `gameId` is the primary key, reconnects and restarts never produce duplicate rows. The schema is created on first launch, and `ts_ms` is added and backfilled automatically for older databases.

### Adding a site

Add an entry to `SITES` in `lib/sites.js` (page URL, env var names and a `parseFrame()` that returns the normalized event), plus a row in the site tables at the top of `dump-monthly.sh`. Nothing else: `capture.js` iterates `SITES`, both dashboards build their tabs from `GET /api/sites`, and the new entry's key becomes a valid value for the `SITES` and `TELEGRAM_SITES` settings.

## Reliability

### Stall watchdog

A capture can stall silently: the process stays alive and the event loop keeps running, but a site stops delivering WebSocket frames. Nothing throws, so neither the retry loop nor the supervisor notices. This repository's own Stake database has a 7.8 h gap and a 54 h gap that both happened inside a single long-lived process.

"No row written for `WATCHDOG_STALE_MS`" is therefore the liveness signal, and each site is watched separately:

1. **Relaunch that site's browser** in-process, then give it one more full window.
2. If that window also passes with no result:
   - **every enabled site is stale**: the process is wedged, so it exits with status 1 and the supervisor (`Restart=always` under systemd, `restart: unless-stopped` under Compose) starts it fresh.
   - **another site is still healthy**: only the stalled site keeps relaunching. Restarting the process would punch a hole in the healthy site's archive to fix a problem it does not have.

Step 1 is routine self-healing and only logs. Step 2 sends a Telegram alert, repeated about once an hour while the outage lasts.

> [!NOTE]
> The default threshold comes from 90 days of Stake data: gaps over 3 min happened 57 times, over 5 min 12 times, over 6 min 7 times, and every gap past 6 min was a real outage. The default therefore triggers a cheap browser relaunch every other day or so and restarts the service only when it matters. Raise `WATCHDOG_STALE_MS` to `300000` for fewer relaunches.

### Browser recycling and CPU

The crash pages are single-page apps that leak memory while left open: a Stake renderer measured 2.1 GB after four days and a Roobet one 9.2 GB after 24 hours. Each site's browser is therefore replaced every `BROWSER_RECYCLE_MS`, and never mid-round: the recycle waits for the next persisted crash, with a two-minute grace period if none arrives. The replacement browser is launched first and the old one is only closed once the replacement has delivered a crash result; if it delivers nothing within three minutes it is discarded, the old browser carries on, and the recycle is retried half an hour later. (A freshly launched browser does not always get the crash stream — on Stake roughly 4 in 10 did not during October 2026 — and the browser being replaced was healthy, so it is never given up before its successor works.) As a backstop, a renderer that outgrows a 1 GB V8 heap is killed and relaunched by the retry loop.

Once the listener is attached, the crash page is parked behind a blank foreground tab. That pauses the page's 60 fps canvas animation, which was costing about a CPU core per site, while frames keep arriving at the network layer. Shuffle's client refuses to reconnect its socket while it believes it is hidden, so that one page is additionally told it is visible; the tab stays parked and the saving stays.

## Deployment

### systemd

`stake-crash.service.example` is a unit template. Run this from the repository checkout, as the unprivileged user the service should run as, with the same Node on `PATH` that you ran `npm install` with:

```bash
sed -e "s|__USER__|$USER|g" \
    -e "s|__WORKDIR__|$PWD|g" \
    -e "s|__NODE__|$(command -v node)|g" \
    stake-crash.service.example | sudo tee /etc/systemd/system/stake-crash.service
sudo systemctl daemon-reload
sudo systemctl enable --now stake-crash
journalctl -u stake-crash -f
```

Then check `curl -s localhost:3000/api/health`. A `200` with a low `staleSeconds` means rounds are actually being written, which `systemctl status` alone does not tell you.

> [!IMPORTANT]
> `ExecStart` must use an absolute `node` path on the **same Node major that built `node_modules`**. `better-sqlite3` is a native addon, so installing dependencies under a different major makes the unit die at startup with `ERR_DLOPEN_FAILED`. After a Node upgrade, run `npm rebuild better-sqlite3` and update the path. nvm does not exist under systemd, so a bare `node` will not resolve.

### Docker

`docker compose up -d --build` is the whole deployment. See [`DOCKER.md`](./DOCKER.md) for the image layout, moving an existing database into the named volume, and container-specific troubleshooting.

## Troubleshooting

**Puppeteer fails to launch on Linux.** Install the shared libraries Chromium needs:

```bash
sudo apt-get install -y libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 \
  libxkbcommon0 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2
```

**The dashboard shows "Disconnected".** The WebSocket client reconnects on its own. If it stays disconnected, the server is down; check its logs.

**One site's tab is empty or stuck.** A red dot on the tab means the site is not being captured: it is missing from `SITES` or its `*_ENABLED` flag is `false`. Otherwise check `/api/health`: `sites.shuffle.staleSeconds` climbing past `thresholdSeconds` while the others stay low means only that capture is down. Logs are prefixed per site (`[SHUFFLE] Capture error: ...`), and a failed capture retries after 10 seconds.

**The temperature gauge or the cold streak watch shows `--`.** The site does not have enough history yet: the gauge needs twice `TEMPERATURE_WINDOW` rounds (four to five hours by default) and the streak watch needs 1000 (about eight hours).

**`dump-monthly.sh` cannot load `better-sqlite3`.** The native module is built for one Node ABI and the `node` on your `PATH` may be another. Run `npm rebuild better-sqlite3`, or point the script at a known-good binary with `NODE_BIN=/path/to/node ./dump-monthly.sh`.

> [!CAUTION]
> These sites rate-limit automated clients. Running several instances from the same IP is likely to get the session blocked.
