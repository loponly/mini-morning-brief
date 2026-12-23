# Mini Morning Brief

A small full-stack app. You put stocks on a watchlist, and the app turns end-of-day price data into a
short, fact-only brief for each one: the numbers, the flags the written rules raise, and one sentence
built from those numbers. It never says buy, sell or hold.

| Part | Where | Stack |
|---|---|---|
| Data import job | `importer/` | Python 3.13, psycopg |
| Brief engine | `api/src/brief/brief-engine.ts` | TypeScript, no dependencies |
| Backend API | `api/` | NestJS 12, TypeScript, `pg` |
| Web app | `web/` | Next.js (App Router), TypeScript, Tailwind, shadcn/ui |
| Database | `api/migrations/` | PostgreSQL 17, node-pg-migrate |

## Run it

```bash
docker compose up
```

That one command starts PostgreSQL, applies the migrations, imports the sample CSV, and serves:

- the web app on http://localhost:3000
- the API on http://localhost:3001

The watchlist starts empty, so open **Watchlist** and add some stocks first.

Nothing needs configuring. To change a port or the database password, copy `.env.example` to `.env`.

### Without Docker

You need Node 24, Python 3.13 and a PostgreSQL database.

```bash
export DATABASE_URL=postgres://user:password@localhost:5432/mini_morning_brief

# 1. Schema
cd api && npm ci && npm run migrate

# 2. Import (Python runs from its own virtual environment)
cd ../importer
python -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python import_prices.py ../data/mini_morning_brief_sample_data.csv

# 3. API on :3001
cd ../api && npm run build && npm start

# 4. Web app on :3000 (in a second terminal)
cd web && npm ci && npm run build && API_URL=http://localhost:3001 npm start
```

## Tests

```bash
cd api && npm test                    # brief engine: 35 tests (Vitest)

cd importer                           # import job: 24 tests
.venv/bin/pip install -r requirements-dev.txt
.venv/bin/python -m pytest            # set DATABASE_URL to include the "import twice" test
```

The engine tests cover each calculation, each flag rule on both sides of its threshold, the
"Not enough history" case, the ordering and the sentence.

There is also a second, independent check. `scripts/crosscheck.py` recomputes the brief for every date
straight from the CSV with `Decimal` arithmetic and compares it with what the API returns:

```bash
# with every stock on the watchlist
python scripts/crosscheck.py http://localhost:3001 data/mini_morning_brief_sample_data.csv
# 61 dates checked, 0 differences
```

## API

| Request | Success | Errors |
|---|---|---|
| `GET /instruments` | `200` list of stocks | |
| `GET /watchlist` | `200` stocks on the watchlist | |
| `POST /watchlist` with `{"symbol": "ALPHAENG"}` | `201` the stock added | `400` bad body, `404` unknown symbol, `409` already on the list |
| `DELETE /watchlist/:symbol` | `204` | `404` not on the list |
| `GET /brief?date=YYYY-MM-DD` | `200` the brief; `date` defaults to the latest date in the data | `400` not a real date, `404` no data for that date |

Errors come back as JSON with a message that says what was wrong:

```json
{ "message": "No price data for 2026-12-19. Data covers trading days from 2026-09-21 to 2026-12-17.", "error": "Not Found", "statusCode": 404 }
```

## How the bad rows are handled

The import **skips a bad row and logs it. It never repairs one.** A brief is only worth reading if every
number in it came from the data, so I would rather lose a day for one stock than invent a volume.

A row is skipped when:

- the date is not a real `YYYY-MM-DD` date
- the symbol, name or sector is missing
- a price is missing, not a number, or not above zero
- the volume is not a whole number above zero
- high is below open, close or low, or low is above open or close
- an earlier valid row already covers the same stock and date (the first valid row wins)

The sample file has four such rows, and this is what the import logs:

```
WARNING skipped line 145: volume must be a positive whole number, got ''
WARNING skipped line 153: ALPHAENG 2026-11-04 repeats line 7 with the same values; kept line 7
WARNING skipped line 322: invalid date '2026-13-01'
WARNING skipped line 395: close must be positive, got -5
INFO 441 valid rows, 4 skipped; 441 new in the database, 0 already there
```

Two of the bad rows (lines 145 and 395) sit next to a valid row for the same stock and day. Rows are
validated before duplicates are checked, so the valid one is kept whichever comes first in the file.

The database enforces the same rules with `CHECK` constraints, so a bad row cannot get in some other way.

**Running the import twice.** `daily_prices` has the primary key `(symbol, trade_date)` and the import is
an upsert on that key inside one transaction. A second run reports `0 new in the database, 441 already
there`. If a corrected file is imported later, the changed values replace the old ones.

## How I read the rules

Where the brief left room, this is what the engine does:

- **Previous 20 days** are that stock's own last 20 trading days before the brief date. A day the stock
  did not trade is not a day.
- **Not enough history**: fewer than 21 rows up to and including the brief date. The card shows that and
  nothing else: no facts, no flags. HORIZONAUTO (15 days of data) is the example in the sample.
- **A stock that did not trade on the brief date** but has the history gets a card saying so, with no
  facts and no flags. I did not carry the last close forward, because that would report a number for a
  day it does not belong to. GANGAPHARMA on 4 Dec 2026 is the example.
- **A date on which nothing traded** (a weekend, or outside the data) is a `404`, not an empty brief.
- **Large move and Notable move never appear together.** 5% or more is Large; 2% up to 5% is Notable.
- **New 20-day high / low** need the close to be strictly above / below. Equal to the high is not a new high.
- **Ordering**: highest flag level, then the size of the day change. Cards without facts come last. Ties
  are broken by symbol so the order never changes between requests.

## Key decisions

**The brief engine is one pure function.** `buildBrief(stocks, date)` takes rows and returns cards. It
knows nothing about NestJS or the database, which is why its tests need no setup, and why the rules can
be read top to bottom in one file.

**Flags are decided on whole numbers.** Prices are converted to paise and the rules are compared as
integer products (`|change| × 100 >= 5 × previous close`). With floating-point percentages a move of
exactly 5% can come out as 4.999…% and miss its flag. Rounding to two decimals happens after the flags
are decided, only for display.

**Plain SQL instead of an ORM.** There are three tables and five queries. `pg` with hand-written SQL is
less to learn and shows exactly what runs. The watchlist history is one query: a `LATERAL` join that
takes each stock's last 21 rows up to the date.

**Migrations are SQL files** run by node-pg-migrate (`api/migrations/`). The schema is never created by hand.

**The web app renders on the server.** Pages fetch from the API on the server, and the Add and Remove
buttons are server actions. There is no client-side state to keep in sync, the API address never
reaches the browser, and the pages work without JavaScript. The date picker is a plain GET form.

**The API is an ES-module project.** NestJS 12 ships as ES modules, so `api/package.json` has
`"type": "module"` and relative imports end in `.js`. Vercel's Node runtime needs this too.

**The UI is built from shadcn/ui components** (Card, Badge, Button, Input) with the theme tokens
changed: a warm paper background, serif headings and monospace figures, so numbers line up and the
page reads like a printed brief. A card's left edge takes the colour of its most serious flag.

**Flags do not rely on colour alone.** Each badge also carries its level as text.

**One shared watchlist.** The brief said a single user is enough, so there is no login. On the hosted
demo this means every visitor sees and edits the same list.

## Hosting

- **Web app:** https://mini-morning-brief.vercel.app (Vercel)
- **API:** https://mini-morning-brief-api.vercel.app (Vercel, NestJS running as one Vercel Function), for
  example [`/brief`](https://mini-morning-brief-api.vercel.app/brief)
- **Database:** PostgreSQL on Supabase's free plan

All three run in Mumbai. The two Vercel projects deploy from this repo, with `api/` and `web/` as their
root directories. The API project has one setting, `DATABASE_URL`, and the web project has one, `API_URL`.

The hosted database was set up with the same two commands as a local one: `npm run migrate` for the
schema and `import_prices.py` for the data. The API connects as its own database role, not as an admin.

## Where things live

```
data/                  the sample CSV
importer/
  import_prices.py     validation, de-duplication and the upsert
  test_import_prices.py
api/
  migrations/          the schema
  src/brief/           brief-engine.ts (rules), brief.service.ts (SQL), brief.controller.ts
  src/watchlist/       controller, service and the request DTO
  src/instruments/     GET /instruments
  src/database/        the pg connection pool
web/
  app/page.tsx         the brief page
  app/brief-card.tsx   one card
  app/watchlist/       the watchlist page and its server actions
  components/ui/       the shadcn/ui components
  lib/api.ts           typed calls to the API
scripts/crosscheck.py  the independent check
docker-compose.yml
```

## What I would improve with more time

- API tests that run the endpoints against a real database. Today the engine and the importer are
  tested, and the endpoints were checked by hand and by the cross-check script.
- Share the response types between the API and the web app. They are written twice now.
- Keep rejected rows in a table or a report file, not only in the log.
- Cache the brief per date and clear it when the watchlist or the data changes.
- A search box on the watchlist page. A list with buttons is fine for 8 stocks, not for 2,000.
- Multi-stage Docker builds for smaller images.
- Check the database server's certificate on the hosted connection. It is encrypted today, but the
  certificate is not verified.

## Optional extras included

- A date picker on the brief page.

## Time spent

About 3 hours.
