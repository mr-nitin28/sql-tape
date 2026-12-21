# Test plan

| Command                    | Coverage                                                                                                                                                              |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test`                 | Identifier quoting, typed comparison and multisets, designer SQL, and CSV formula handling                                                                            |
| `npm run test:integration` | Real PostgreSQL results, multi-statement DDL/DML, SQLSTATE, transaction status, plans, catalog, precision, fixtures and content                                       |
| `npm run test:e2e`         | The production bundle with IndexedDB, Web Locks, Monaco, worker assets, dataset isolation, recovery, CSV, snapshots, accessibility, offline reload, and mobile sizing |
| `npm run check`            | Formatting, lint, TypeScript, unit and integration tests, and production compilation                                                                                  |

Browser tests use independent browser contexts and run against Vite Preview. The benchmark times boot through a ready Company workspace and PostgreSQL-reported execution through PGlite for a 1,000-row query. Each warm run discards the first two samples and reports p50/p95 for the remaining ten.

Release blockers include corrupted data, incorrect reported results or grades, concurrent workspace writers, loss of access to core keyboard flows, and a failure to boot against actual production assets. Run a smoke check on the deployment host to verify base paths, WebAssembly MIME type, headers, and offline update behavior.

## Focused interface check

After building, set the browser variables below and run this subset when changing the workbench or practice screens.

```powershell
npm run test:e2e -- --workers=2 --grep "WCAG|expanded panels|practice navigation|mobile layout|guide,|diagnostics|subscriptions are selectable|subscription starter|reloads offline"
```

## Interview practice

Run `npm run validate:content` to check lesson and challenge SQL, including both inputs for each of the 600 questions. The six reference hashes include each question ID, the output columns and the returned rows. Unordered results are sorted before hashing. Each answer must return rows and must change on the alternate data. When an answer changes, review the affected rows before updating the corresponding hash in `tests/integration/interviews.test.ts`.

Build first, set the browser variables below and run the focused browser checks.

```powershell
npm run test:e2e -- --workers=2 --grep "medium interviews|grader checks|practice navigation|subscription starter"
```

Check the selected workspace's default dataset, schema, output paging, filters, separate drafts, read and write checks, classic progress and the timed session. Verify that practice writes leave the workbench untouched.

## Dataset upgrades

Run `npm run check` first. It checks both versions of each fixture, the original rows after expansion, the live schema checks, domain relationships, examples and pinned grading data. After the build, use the browser variables below and run the following cases in separate browser contexts.

```powershell
npm run test:e2e -- --workers=2 --grep "saved lab expansion|six expanded datasets|subscriptions are selectable|subscription starter|legacy IndexedDB"
```

Verify that an edited lab gains the extra rows once, retains drafts and custom tables and resets to the expanded version. An altered starter table, a reserved ID or a unique constraint failure must leave the old database available. Verify that a restored snapshot keeps its original rows after reload. Check that Company v1 still resets to its original data.

## Repeatable release run on Windows

```powershell
npm run check
$env:SQL_LAB_BROWSER = 'chrome'
$env:SQL_LAB_MATRIX = '1'
npm run test:e2e -- --grep-invert "records warm" --workers=2
npm run test:e2e -- --grep "records warm" --workers=1
```

Leave the browser override unset to use Playwright’s Chromium. Install browsers before the first run. Time the benchmark separately with other heavy workloads stopped. Keep the display cap, query and sample count unchanged for comparisons. The engine timing excludes browser rendering, catalog refresh and the test harness. Cold timing includes the first seeded result.

The release suite covers immediate reload while typing, blocked secondary editors, legacy storage and pinned reset, multi-block updates, truncation, snapshot restore, failed generation replacement and recovery from an aborted transaction. It also exercises the examples menu, generated SELECT, filtered CSV, SQL download, practice filters and history search. UI coverage includes focus restoration from the schema drawer, toolbar and document widths from 320 to 1,280 pixels, expanded panels, previous and next exercises, separate answer drafts, the timed assessment reset and automated axe checks in light and dark themes. The integration suite executes the billing examples directly from the quickstart.
