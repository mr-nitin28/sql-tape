# Implementation handoff

See the [audit and maintenance report](IMPROVEMENT-REPORT.md), [first-session walkthrough](QUICKSTART.md) and [dataset catalog](DATASETS.md). The workbench has seven deterministic PostgreSQL datasets. Each retains its original version for existing workspaces and grading.

## December 21, 2026 · Learn and QA Lab layout

Learn and QA Lab now share the Interview practice page margins and sidebar sizing. Removing the 1,320-pixel page limit gives the extra space to the lesson examples and QA editor. At 760 pixels and below, the collapsible lesson or challenge list sits above the content.

All six focused Playwright cases passed on the Windows production build in Chrome, Firefox and WebKit. At 320, 390, 768, 1,024, 1,440 and 1,920 pixels, both pages had equal side margins, no horizontal page scrolling and a full-width example or editor inside the content panel. The navigation checks covered mobile browsing and draft retention. Screenshots at 390 and 1,680 pixels also confirmed the layout on both pages.

## December 21, 2026 · Interview practice

The Medium collection has 100 questions for each of Subscriptions, E-commerce, Banking, Education, Healthcare and Software QA. Each lab combines 10 business cases, 86 applications of shared SQL techniques to its own schema, and four data changes. The 117 previous questions remain in Classic with their original IDs and versions. All 230 lessons and 30 QA scenarios remain available.

The [practice guide](QUICKSTART.md#interview-practice) covers dataset selection, the schema and output views, and timed assessments. The page uses the active lab as its initial filter. Company and blank workspaces start with all six datasets. The workbench database is separate from practice data, even for write exercises.

The 600 reference statements were executed against their version 2 data and one altered input per lab. Early checks found empty groups and some unchanged results. The final 1,200 executions produced nonempty outputs within the grading limit, and all 600 changed on alternate data. The integration checks pin the columns and rows in each lab. A Banking regression case verifies that a correct update without the requested returned columns fails.

The desktop review covered the three-column layout at 1,280 and 1,760 pixels, a dark schema and solution view at 1,536 pixels, and narrow views at 320 and 390 pixels. The initial browser run timed out looking up two selects by the text of their wrapping labels. The tests now use combobox roles and accessible names. The Learn and empty-search paths also exposed a missing selection when no grading result existed. The result now requires an actual matching submission.

`npm run check` passed ESLint, TypeScript, formatting, 6 unit tests, 43 integration tests and the production build. Vite retained the existing PGlite conditional import, direct eval and bundle-size warnings.

Across the production runs on Windows, **18 distinct Playwright cases passed** after fixes and reruns, six each in Chrome, Firefox and WebKit. The main matrix passed 16 of 18 while the Learn fix was being built. The mobile regression test initially tried to fill a collapsed search field. After opening **Browse challenges** first, the final navigation run passed in all three engines, including Learn, empty search recovery, switching questions and preserving independent drafts. Duplicate runs are excluded from the total.

The other cases verified the 600-question collection, each 100-question dataset, topic filtering, schema from the practice database, paging, incorrect and correct submissions, write rollback and workbench isolation, saved Classic progress and the assessment timer. The result comparison test checked document width at 320, 390, 768, 1,280 and 1,728 pixels and automated WCAG 2.1 A/AA axe rules in light and dark mode. Automated checks cover a subset of accessibility issues.

## December 20, 2026 · Expanded datasets

Subscriptions, E-commerce, Banking, Education, Healthcare and Software QA grew from 4,702 to 21,912 rows across 46 tables. The Company fixtures and the empty workspace are unchanged. New labs use version 2. **Switch workspace** opens a saved lab. **Workspace settings** displays its version. A first upgrade can take longer while the worker makes a copy.

For an eligible version 1 workspace, the app checks the live schema and sample ID range, copies the original database and adds rows to the copy. The version and storage pointer change together after success. A schema or ID conflict leaves the workspace at version 1. Use **New workspace** for an independent version 2 copy. Restoring a snapshot marks it to preserve its contents on subsequent opens.

`npm run check` passed lint, TypeScript, formatting, 6 unit tests, 36 integration tests and the production build. Vite still reported PGlite's conditional Node imports and direct eval, plus the large bundle warnings. The tests check the original and expanded SQL checksums, original row preservation, all table counts, domain relationships, example results, billing walkthrough and pinned challenge references.

Production Playwright checks used isolated browser profiles on Windows. Chrome, Firefox and WebKit each opened all six expanded datasets from the menu, verified a table count in each, and switched back to Company. The saved Subscriptions test retained an edited plan, a custom table, an extra customer and a draft. It found 481 customers after opening and reloading, then 480 after an explicit reset. A reserved student ID in Education and a duplicate project name in Software QA both left the original workspace usable.

All **24 focused browser cases passed**, eight each in Chrome, Firefox and WebKit. In Banking, an extra column and its value survived the compatibility check. After removing that column, explicitly restoring the snapshot and reloading preserved the original 360 transactions. Other checks covered starter SQL download, version 2 examples, practice filtering, draft recovery and resetting the older Company storage format to version 1. These were local tests in isolated profiles. Existing user browser data was not accessed.

## December 15, 2026 · Subscriptions

`npm run check` passed linting, TypeScript, formatting, 6 unit tests, 30 integration tests and a production build. Vite still reports the PGlite and bundle size warnings listed below.

The top workspace menu now separates **Saved workspaces** from **Create from dataset**. Selecting **Subscriptions** previews the five tables and suggests a fresh workspace name. **New workspace → Starting dataset** still works. Creation runs the unpaid invoice example and expands the live invoices table in Explorer. The download contains the original schema and seed. Existing workspaces, saved drafts, the version 1 checksum and grading fixtures are unchanged.

The [billing guide](DATASETS.md#how-billing-works) covers all seven examples. The dataset check verifies the 966 rows, four foreign keys, dates, invoice prices, billing periods and capture totals. It distinguishes 28 invoices with no attempts from four with failed attempts only. Of 320 settled invoices, 25 have two captures and 46 recovered after a failure. These groups overlap.

The production build passed **18 focused Playwright cases** on Windows, six each in Chrome, Firefox and WebKit. Both creation paths, cancellation, starter SQL download, the initial 32 rows, the 25 split invoices, switching back to Company, draft recovery and practice filtering passed. The same run exercised expanded panels, exercise navigation, mobile sizing, keyboard focus and automated WCAG 2.1 A/AA rules in light and dark mode. Automated checks cover a subset of accessibility issues.

In Chrome against the development server, the downloaded SQL matched the pinned SHA-256 after line-ending normalization. The 360 × 720 setup dialog had a scroll width and client width of 330 pixels. Running the churn query returned 0%, 0% and 50% for the January through March cohorts. The five raw CSV exports contained 966 rows with distinct IDs within each table.

## December 14, 2026 review

`npm run check` passed with ESLint, strict TypeScript, formatting, 6 unit tests, 30 integration tests and the Vite production build on Node 22.18.0. The ten dataset cases verify seven current seeds, the preserved Company v1 seed, the empty workspace and both SQL scripts in the quickstart. The content suite checks all 230 lessons and all 147 graded items. The development server opened PostgreSQL 19.0, returned 12 employees and reopened the skills table after reload in Chrome without page exceptions.

Across the production runs, **49 distinct browser cases passed**. This comprises 17 in Chrome, 16 in Firefox and 16 in WebKit. The functional matrix initially reported 41 passes, two selector timeouts and two intentional skips for the Chromium-only heap check. A focused six-case run passed the corrected subscription test and a separate recovery test in all three browsers. The three final performance cases passed separately. The counts exclude duplicate runs.

All three browsers exercised the golden SQL script, a blocked second writer, atomic CSV import, snapshot restore, isolated grading, the assessment deadline, offline reload, WCAG 2.1 A/AA axe rules on the initial screen and new-workspace dialog, schema search, result filters and CSV, SQL downloads, history, SQLSTATE recovery, draft restore, multi-block writes and truncation, quota recovery, worker termination and the original Company v1 database format. Automated rules cover a subset of accessibility issues.

The desktop review used 1440 × 900 light and dark workbench views and a 1280 × 800 learning view. The small-screen check found horizontal overflow at 320 pixels. After the navigation adjustment the measured document width matched the viewport at 320 and 390 pixels. The 390 × 844 layout also fit vertically. A 320 × 640 display uses vertical scrolling. Wide tables scroll inside the results region.

An immediate reload while typing exposed a race with IndexedDB. The workbench now preserves the pending active tab in session storage on page exit and restores it only after lock acquisition. A newer, independent edit stays intact and conflicting text opens separately. The focused production tests passed in all three browsers, including fallback after an invalid empty cluster response. During the wider run two browser tests reached the practice screen but failed to locate the dataset select by its full label. Rerunning with the accessible combobox name resolved the selector failure.

The Chromium benchmark kept exactly one database worker after each of 20 workspace switches. Post-GC page heap measured 14.13, 15.40 and 15.74 MiB after switches 2, 10 and 20. These numbers exclude WASM and worker heaps.

### Before and after on the same machine

Both releases ran locally with one Playwright worker for these measurements. The baseline used the original Company seed. The updated run used Company v2. Cold time is a single fresh browser context through the first seeded result and Ready status. The warm test runs the same 1,000-row `generate_series` query 12 times and drops the first two samples. The status-bar timer includes PGlite execution and its filesystem synchronization. It excludes React rendering, the subsequent live catalog refresh and the test harness. The reported p95 is the largest of ten samples.

| Browser               | Cold before | Cold after | Median before | Median after | p95 before | p95 after |
| --------------------- | ----------: | ---------: | ------------: | -----------: | ---------: | --------: |
| Chrome 158.0.8127.108 |     6.612 s |    5.327 s |       44.3 ms |       8.5 ms |    46.6 ms |   10.5 ms |
| Firefox 159.0         |     8.474 s |    6.730 s |       53.5 ms |       8.0 ms |    67.0 ms |   15.0 ms |
| WebKit 27.2           |    10.749 s |    8.074 s |      606.0 ms |      10.5 ms |   656.0 ms |   12.0 ms |

The warm median met the 150 ms target in all three engines. Cold time improved by 19–25% in these samples and still exceeded 5 seconds. The next performance review should separate asset transfer, WebAssembly compilation, cluster decompression and the first durable write. Repeat cold samples on the deployment host before treating these figures as representative. The warm speedup applies to the new generation format. Existing databases retain their previous filesystem behavior until replacement.

### Compatibility and deployment

New generations use incremental IndexedDB block storage. Existing generations continue with their original PGlite filesystem. There is no in-place migration. The Company v1 fixture remains byte-for-byte compatible after line-ending normalization. A restore or reset creates a new generation. Keep an independent database snapshot and download important SQL tabs before changing hosts or replacing data.

The production build includes a hashed, approximately 4.4 MB compressed blank cluster. This is a speed versus download-size trade-off. Measurements on localhost do not predict performance over a slow connection. Storage reconstruction and large SQL results still require memory. Only the first 1,000 rows per result are shown. Filters and result CSV operate on that displayed sample. A database snapshot excludes scripts, history and practice progress.

## Original release evidence

The following measurements describe the earlier six-dataset build.

### Verification

The project installed cleanly with `npm ci` on Node.js 22.18.0. This install reported zero npm audit findings. The 5 unit and 24 integration tests passed. The source also passed strict TypeScript, ESLint, and Prettier, and Vite produced the static site in `dist/`. A development-server smoke test with fresh dependency optimization returned the seeded Company rows.

Browser tests serve the production build. They exercise the golden SQL script, transaction recovery, workspace isolation, quoted table design, record edits, CSV and data SQL round trips, storage quota recovery, PGlite snapshot restore, isolated grading, assessment deadlines, offline reload, mobile layout, and axe WCAG 2.1 A/AA checks.

Across the browser runs, 11 Chrome cases, 10 Firefox cases, and 10 WebKit cases passed. The final follow-up reran workspace ownership, recovery, accessibility, and the golden path after the Web Lock and editor contrast changes. It also ran the entire WebKit suite. That follow-up reported 19 passes and two skips for the Chromium-only heap check.

### Performance

Measurements on Windows with an AMD Ryzen 5 5600H against localhost. Cold start is a single sample for an empty browser context through the seeded workspace's ready state. Warm results use ten 1,000-row queries after two warm-ups and include time in PGlite, including browser filesystem synchronization. Chrome and Firefox were measured during a two-worker matrix run.

| Browser               | Cold start | Warm p50 | Warm p95 |
| --------------------- | ---------: | -------: | -------: |
| Chrome 158.0.8127.108 |     6.86 s |  59.1 ms |  83.1 ms |
| Firefox 159.0         |     8.17 s |  77.5 ms | 108.0 ms |
| WebKit 27.2           |     9.95 s | 610.5 ms | 665.0 ms |

The proposed 5 s cold-start target was exceeded in these runs. WebKit also exceeded the 150 ms warm median target. The Chromium switch benchmark retained one active database worker after each of 20 switches. Post-GC page heap was 13.88 MiB after switch 2, 15.16 MiB after 10, and 15.51 MiB after 20. These heap values cover the page's JavaScript heap and exclude WASM memory.

## Scope and limitations

- SQL table export carries up to 1,000 rows into a matching schema. Binary snapshots provide same-version PGlite database backup and restore.
- The UI uses Tailwind CSS, Lucide, and native browser dialogs for tool and confirmation panels.
- Vite emits warnings about the size of several bundles and about PGlite's bundled conditional Node imports and Emscripten eval sites. The application does not add a policy that permits script evaluation.
- Deployment is pending. No production URL or Git revision is available in the supplied workspace.
