# SQL Workbench Lab

SQL Workbench Lab is a browser-based PostgreSQL editor, local database workbench, and practice environment. It runs PostgreSQL in a WebAssembly worker. The app uses the browser's IndexedDB for workspaces, editor drafts, history, and learning progress.

## Run locally

Use Node.js 22.12 or later in the 22 LTS line, or Node.js 24 LTS.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite. The first launch opens the Company dataset and runs a sample query. Use **New workspace** to start with an empty database or choose a dataset. Open a table in **Explorer** to see its structure, edit rows, or import CSV. Use **Workspace settings** for SQL import, binary snapshots, reset, and deletion.

Choose **Quick guide** for a walkthrough or **Examples** for queries and expected results. The [first-session guide](docs/QUICKSTART.md) includes a billing exercise verified by the integration suite. Seven datasets cover company operations, subscriptions, e-commerce, banking, education, healthcare and software QA.

Use **Open SQL file** on the right of the query toolbar to review a local script and **Download SQL file** to save a copy. Explorer searches table and column names. The code icon beside a relation opens a SELECT without executing it. Results and history have separate filters. A filtered CSV contains the matching loaded rows.

Use **Expand editor** or **Expand results** to focus on one panel. Press Esc to restore the split. On a phone, the panel icon opens Explorer and **Browse lessons** or **Browse challenges** opens the practice index.

**Run query** and Ctrl+Enter or Cmd+Enter run the selection when present and the entire editor otherwise. The Run menu includes **Run all SQL**, **Run selection**, and **Explain query**. Query tabs share the workspace's PostgreSQL session. Commit or roll back an open transaction using the toolbar or SQL.

The practice library includes 230 guided exercises, 117 interview questions, and 30 QA scenarios. Filter lessons and interviews by dataset. Interview grading runs real SQL in separate fixture sessions. The assessment deadline continues while the tab is closed or in the background.

## Verify and build

```sh
npm run check
npx playwright install chromium firefox webkit
npm run test:e2e
npm run preview
```

`check` runs lint, strict type checking, formatting, unit and integration tests, and a production build. Set `SQL_LAB_MATRIX=1` to include Firefox and WebKit in the browser suite. Set `SQL_LAB_BROWSER=chrome` to use a local Google Chrome installation for the Chromium project.

## Deploy

Publish `dist/` to a static HTTPS host. Serve `.wasm` as `application/wasm` and JavaScript as `text/javascript` or `application/javascript`. Keep HTML and `sw.js` revalidatable and cache hashed assets as immutable. The build uses relative URLs and can be hosted in a subdirectory. Browser storage belongs to its origin. A move to a different host requires exporting snapshots from the original origin and restoring them at the new one.

The production build creates a hashed, empty PGlite cluster for faster setup. Serve the `.tar.gz` asset as a file without an extra HTTP content encoding. The worker checks the asset hash and falls back to local initialization if the file is missing or invalid.

Geist and JetBrains Mono are served locally. The release includes [Geist](public/fonts/Geist-LICENSE.txt) and [JetBrains Mono](public/fonts/JetBrains-Mono-LICENSE.txt) font notices.

- [Audit, priorities and maintenance](docs/IMPROVEMENT-REPORT.md)
- [Architecture](docs/ARCHITECTURE.md)
- [SQL support and limitations](docs/SQL-COMPATIBILITY.md)
- [Dataset catalog](docs/DATASETS.md)
- [Security and data boundaries](docs/SECURITY.md)
- [Test plan](docs/TEST-PLAN.md)
- [Release checklist](docs/RELEASE-CHECKLIST.md)
- [Verification and handoff](docs/HANDOFF.md)
