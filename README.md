# SQL Workbench Lab

**A browser-native PostgreSQL workbench, database playground, and interactive SQL learning lab — powered by PostgreSQL in WebAssembly with zero backend setup.**

SQL Workbench Lab lets anyone write and run real PostgreSQL queries, design tables, inspect live schemas and relationships, edit rows, import/export CSV & SQL, and practice with **230 guided lessons**, **600 medium interview questions**, **117 classic challenges**, and **30 QA debugging scenarios** directly in the browser. Everything stays local to your device using Web Workers, IndexedDB, and Web Locks.

---

## Key Features

### Real PostgreSQL Workbench

- **Full In-Browser PostgreSQL Engine**: Powered by [PGlite](https://github.com/electric-sql/pglite) (`0.6.2`, PostgreSQL `19.0`) inside a dedicated Web Worker so queries never freeze the UI.
- **Monaco SQL Editor**: Multi-tab editor with PostgreSQL syntax highlighting, live schema-aware autocomplete, query formatting (`sql-formatter`), light/dark themes, and keyboard shortcuts (`Ctrl+Enter` / `Cmd+Enter` to run selection or active tab).
- **Execution & Diagnostics**: Multi-statement script execution, `Run selection` / `Run all SQL`, `EXPLAIN` query plans, transaction controls (`BEGIN`, `COMMIT`, `ROLLBACK`, `SAVEPOINT`), `SQLSTATE` error codes with exact line/column mapping and contextual advice, and searchable query history.
- **Virtualized Result Grid**: Handles up to 1,000 displayed rows smoothly with type-aware column icons, clear badges for `NULL`, empty strings (`''`), and booleans, live row filtering, and spreadsheet-safe or raw CSV export.

### Visual Database Tools

- **Schema Explorer**: Searchable tree of schemas, tables, views, routines, columns, primary/foreign keys, indexes, and triggers, plus one-click `SELECT` generation.
- **Interactive Entity Relationship Diagram (ERD)**: Live catalog-derived diagram displaying table columns, `PK`/`FK` badges, data types, and hover connection tracing.
- **Visual Table Designer**: Create and alter tables, columns, data types, defaults, `CHECK` constraints, and foreign keys with live DDL SQL preview before applying.
- **Safe Record Editor & CSV Import**: Inspect base-table structure, edit or insert rows safely using unique row keys, export `INSERT` scripts (`Data SQL`), and import CSVs with column mapping and atomic validation.

### Local Persistence & Isolation

- **Multi-Workspace Storage**: Create blank databases or spin up isolated practice workspaces. Each workspace uses its own IndexedDB generation protected by the browser Web Locks API so two tabs never corrupt the same database.
- **Snapshots & Offline Support**: Export/restore binary workspace snapshots (`.sql-lab`), import/export `.sql` scripts, reset workspaces cleanly, and reload offline once production assets are cached by the service worker.

### Guided Learning, Interviews & QA Lab

- **Learn (`230` guided exercises)**: Step-by-step PostgreSQL curriculum with syntax-highlighted examples, one-click "Open in workbench", practice prompts, answers, and progress tracking.
- **[Interview practice](docs/QUICKSTART.md#interview-practice)** offers 100 medium questions per lab across six expanded datasets. Compare your output to the expected rows, inspect the schema, or reveal a hint and worked solution. Choose Classic to continue the 117 earlier challenges. Timed assessments run for 15 minutes with 10 questions.
- **QA Lab (`30` scenarios)**: Realistic data-defect investigations (orphan records, duplicate staging rows, status drift, missing constraints) with SQL fix verification.

---

## Built-in Practice Datasets

Start with an **Empty workspace** or choose from **7 synthetic datasets** with **21 curated examples**.

The six expanded datasets contain 21,912 rows. Compatible saved labs receive the new rows once on opening. A conflicting schema or ID keeps the previous version usable. Check **Workspace settings** for the version. Select **New workspace** for a separate fresh copy.

For **Subscriptions**, open the workspace menu and choose **Built-in datasets → Subscriptions** to switch directly without a setup popup. The [billing dataset](docs/DATASETS.md#how-billing-works) has 5 tables, 5,071 synthetic rows and 7 example queries. Use **New workspace** to create custom workspaces or choose **Download starter SQL** for a standalone copy of the schema and data.

| Dataset                  | Tables |  Rows | Highlights                                                                    |
| ------------------------ | -----: | ----: | ----------------------------------------------------------------------------- |
| **Company** (v2 default) |     10 |   619 | Departments, employees, reporting lines, salary history, skills, attendance   |
| **Subscriptions**        |      5 | 5,071 | Plans, churn windows, unpaid invoices, split captures, payment retries        |
| **E-commerce**           |     10 | 4,596 | Categories, products, orders, order items, inventory, shipments, returns      |
| **Banking**              |      7 | 4,233 | Customers, branches, account types, accounts, ledger transactions, loans      |
| **Education**            |      7 | 2,582 | Departments, students, teachers, courses, enrollments, exams, results         |
| **Healthcare**           |      8 | 2,682 | Synthetic patients, doctors, appointments, treatments, prescriptions, billing |
| **Software QA**          |      9 | 2,748 | Projects, releases, builds, test runs/results, defects, unconstrained staging |

---

## Tech Stack

- **Frontend**: React 19, TypeScript (strict), Vite, Tailwind CSS v4, Lucide React
- **Editor & Grid**: Monaco Editor, TanStack Table + TanStack Virtual, `sql-formatter`, Papa Parse
- **Database & Storage**: `@electric-sql/pglite` (PostgreSQL WASM), IndexedDB (`idb`), Web Locks API, Service Worker
- **State & Validation**: Zustand, Zod
- **Testing**: Vitest (unit & integration), Playwright + `@axe-core/playwright` (E2E & WCAG 2.1 A/AA)

---

## Getting Started

### Prerequisites

- **Node.js** `22.12+` (22 LTS) or `24+` (24 LTS)

### Run Locally

```sh
git clone https://github.com/mr-nitin28/sql-tape.git
cd sql-tape
npm ci
npm run dev
```

Open the local URL printed by Vite in your browser. On first launch, the app creates **Company Lab** and runs an example query automatically.

> See [docs/QUICKSTART.md](docs/QUICKSTART.md) for a complete walkthrough of the workbench, shortcuts, transactions, and practice modes.

---

## Scripts & Verification

```sh
# Run lint, typecheck, formatting check, unit tests, integration tests, and production build
npm run check

# Run individual checks
npm run lint
npm run typecheck
npm run format:check
npm test                  # Unit tests (Vitest)
npm run test:integration  # PGlite engine, dataset, and curriculum validation
npm run validate:datasets # Validate dataset checksums, counts, and foreign keys
npm run validate:content  # Validate guided exercises and challenge fixtures
npm run build             # Production build -> dist/
npm run preview           # Preview the production build locally
```

### Browser End-to-End Tests

Build the production bundle first, then run Playwright against the preview server:

```sh
npm run build
npx playwright install chromium firefox webkit
npm run test:e2e
```

- Set `SQL_LAB_BROWSER=chrome` to run Chromium tests against a local Google Chrome installation.
- Set `SQL_LAB_MATRIX=1` to include Firefox and WebKit alongside Chromium.

---

## Project Structure

```text
src/
  app/          Workbench shell, session orchestration, Zustand store
  components/   Monaco SQL editor, syntax-highlighted SqlCode block, accessible UI primitives
  content/      Guided lessons, interview challenges, QA scenarios, isolated evaluator
  datasets/     Versioned SQL schema/seed fixtures, manifests, and curated examples
  engine/       Typed worker RPC, PGlite adapter, live catalog reader, protocol schemas
  features/     Explorer, Results/DataGrid, Table Designer, Record Editor, ERD, Learning, Settings
  lib/          PostgreSQL identifier/type helpers, CSV codecs, error position diagnostics
  storage/      IndexedDB metadata, Web Lock ownership, generation recovery, snapshots
tests/
  unit/         Identifier quoting, CSV, result comparison, and diagnostic offset tests
  integration/  Real PGlite execution, dataset integrity, and challenge grading tests
  e2e/          Browser persistence, locks, offline reload, WCAG 2.1 A/AA, mobile, and benchmarks
```

---

## Static Deployment

SQL Workbench Lab compiles to a static bundle in `dist/` with relative asset paths (`base: "./"`), so it can be deployed to any static HTTPS host or subdirectory:

1. Build with `npm run build` and publish `dist/`.
2. Ensure `.wasm` files are served as `application/wasm` and JavaScript files as `text/javascript` or `application/javascript`.
3. Keep `index.html` and `sw.js` revalidatable, and cache hashed files under `dist/assets/` as immutable.

> Browser storage is scoped per origin. Moving workspaces to a different domain or origin requires exporting `.sql-lab` snapshots from **Workspace settings** and restoring them at the destination.

---

## Documentation

- [Quickstart Guide](docs/QUICKSTART.md) — Walkthrough of core workflows and troubleshooting
- [Architecture](docs/ARCHITECTURE.md) — Worker RPC, storage generations, and evaluation model
- [PostgreSQL Support & Limitations](docs/SQL-COMPATIBILITY.md) — Verified SQL features and browser boundaries
- [Dataset Catalog](docs/DATASETS.md) — Table counts, business rules, and fixture versioning
- [Security & Data Boundaries](docs/SECURITY.md) — Local-only storage model and import safety
- [Test Plan](docs/TEST-PLAN.md) — Unit, integration, and browser acceptance coverage
- [Release Checklist](docs/RELEASE-CHECKLIST.md) & [Handoff](docs/HANDOFF.md) — Release verification and benchmarks
