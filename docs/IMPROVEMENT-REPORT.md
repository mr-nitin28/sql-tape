# SQL Workbench Lab improvement report

## Goals and release decisions

The first session should let a learner run, understand and verify a real query without leaving the workbench. Returning users should keep their data, find earlier SQL and get back to the editor quickly. Performance work must preserve transaction, precision and storage guarantees. This review covers the source, packaged app and synthetic fixtures in this repository. Deployment and user research are outside the measurements.

## What changed

The workbench now opens examples for every seeded domain and offers self-contained queries for an empty workspace. The editor labels older output, opens the exact submitted SQL, and downloads a plain SQL file. Search covers schema columns, displayed rows and query history. The practice index supports dataset filtering and shows the number completed in the current list.

Company v2 adds skills and salary changes while retaining v1 resets. The six other datasets now include 21,912 synthetic rows across 46 tables. Subscriptions grew from 966 to 5,071 rows. Its graded reconciliation problem keeps its original fixture and tests failed attempts, partial payments and overpayments. Seven datasets now support 230 guided exercises, 600 medium interview questions, 117 classic questions and 30 QA scenarios. See [the dataset catalog](DATASETS.md) for fixture contracts and [the quickstart](QUICKSTART.md) for a runnable verification.

The largest engineering change is the storage backend for new workspaces. It commits changed file blocks in one IndexedDB transaction per flush. Compatible saved labs can move to a new storage generation when their datasets expand. Reset and snapshot restore also create a new generation. The production build also includes a compressed empty cluster. The additional asset is approximately 4.4 MB. A first load over a slow network may take longer than the localhost measurements. [Architecture](ARCHITECTURE.md) explains the persistence model and [handoff](HANDOFF.md) records test evidence and performance.

## December 14 baseline measurements

The automated project check passed with 6 unit and 30 integration tests. Across the production runs, 49 distinct browser cases passed after a selector correction. Those checks covered seven datasets, the older Company fixture and the two SQL walkthrough scripts at the time. See the [latest checks](HANDOFF.md) for version 2 coverage. The release remains local.

| Metric                                              | Initial measurement | Updated measurement                                     | Decision                                                                   |
| --------------------------------------------------- | ------------------- | ------------------------------------------------------- | -------------------------------------------------------------------------- |
| Median engine time for 1,000 rows                   | 44.3–606.0 ms       | 8.0–10.5 ms                                             | Met the 150 ms target in each engine. Keep the existing durability checks. |
| First ready workspace                               | 6.612–10.749 s      | 5.327–8.074 s                                           | Improved in each engine. Keep the 5-second target open.                    |
| Database workers after 20 switches                  | One                 | One                                                     | Keep the single-owner lock and the disposal regression test.               |
| Reopening and resetting the earlier Company version | Original storage    | Legacy reopen and v1 reset tested in all three browsers | Keep historical fixtures and file handling available.                      |

These ranges cover three browser engines on localhost. Cold timings are single observations. Warm timings are medians from ten samples per browser. See the [verification record](HANDOFF.md) for browser-specific results, earlier failures, reruns and limits.

## Audit findings

| Priority | Finding from the initial audit                                                                                                                                                       | Decision                                                                                                                                                                                | Release check                                                                                                                 |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| P0       | Drafts load before lock acquisition and editor writes can continue after an ownership failure.                                                                                       | Load after acquisition, prevent edits without ownership and never run user drafts on startup.                                                                                           | Competing tab cannot overwrite an owner’s query. Reload retains edits.                                                        |
| P0       | A failed transaction displays an error position with little recovery guidance. A subsequent edit can make displayed output ambiguous.                                                | Retain the server diagnostic, show the submitted line and recovery guidance, and identify the last execution when the draft changes.                                                    | Test a multiline Unicode error and aborted transaction recovery.                                                              |
| P1       | The default persistent filesystem reconciles the data directory even on ordinary reads. Startup initializes a new cluster, syncs seed transactions and requests metadata repeatedly. | Use tracked file changes for new generations, preserve legacy stores, and reuse a clean build-time cluster for fresh workspaces. Keep synchronous persistence and live catalog refresh. | Measure fresh starts and warm queries, reload after writes and truncation, verify recovery, offline boot and worker disposal. |
| P1       | The editor writes a full draft and history to IndexedDB per edit. Results subscribe to unrelated editor changes.                                                                     | Coalesce rapid typing, flush at lifecycle boundaries and isolate rendering of expensive components.                                                                                     | Type, switch and reload. Test failed writes and verify the latest draft survives.                                             |
| P1       | Five seeded domains start with no example. The new workspace form gives no scale or suggested checks. Many generated labels are generic.                                             | Give every domain runnable examples, expected output and dataset size. Add a coherent subscription lifecycle with real date and payment edge cases. Preserve existing fixture bytes.    | Pin seed hashes, counts, business invariants and every sample result in PostgreSQL.                                           |
| P1       | The toolbar and header repeat navigation while useful actions require several steps. Schema filtering misses columns. Results and history have no search.                            | Bring examples and help forward, generate a quoted preview from the live catalog and filter loaded results and history.                                                                 | Keyboard, small screen, light and dark review. Export only the rows promised by the current view.                             |
| P2       | A large curriculum is hard to navigate by dataset. Feedback can outlive an edited submission.                                                                                        | Add dataset filters, completion counts and better grading feedback.                                                                                                                     | Check filters, changed answers and timed mode.                                                                                |

## Interface plan

Keep the editor and its output as the centre of the screen. A spacious introduction above the editor would hide rows on laptops. Replace it with a compact workbench heading, contextual shortcuts and a persistent way to open examples. Keep help optional so experienced users can begin typing immediately.

```text
Lab mark     Workbench    Learn    Interviews    QA Lab     Workspace    Settings
SQL Workbench                                      Quick guide   Examples   New workspace
Explorer        |  SQL tabs                                       New / Open
Schema search   |  Run query        Format        Transaction       Shortcut
Tables          |  SQL editor
  Columns       |  ----------------------------------------------------------
  Keys          |  Results     Messages     History           Filter    Export
Relationships   |  Returned rows and result count
Ready           PostgreSQL     Transaction state                  Local storage
```

Use paper white #ffffff, mist #f4f6fa, ink #1b253b, indigo #5046bd, teal #08715b and red #a12642. Segoe UI carries controls and headings. Cascadia Code or Consolas carries SQL and cell values. Keep controls left aligned by task. A small relational mark and highlighted SQL verbs give the tool its identity. Reserve colour for selections, actions, errors and state. Preserve focus indicators. Small screens move the explorer into a drawer and retain the core actions.

## Maintenance policy

- Each change to a dataset needs immutable versioned SQL, a normalized SHA-256, expected table counts, valid keys and domain assertions. Existing workspace resets must resolve their exact version.
- Each graded problem needs a reference, a changed fixture and a check against shortcuts such as a constant answer. Preserve numeric precision, duplicates, SQL NULL and required ordering.
- Run `npm run check` before handoff. Run the browser matrix against the newly built production site. Record the versions, timing method, results, skipped tests and limitations in [HANDOFF.md](HANDOFF.md).
- Treat data loss, a second writer, incorrect SQL or grades and inaccessible essential actions as release blockers. Investigate a cold start above 5 seconds or a warm 1,000-row median above 150 ms. Record regressions even when tests pass.
- Before changing the engine or persistence format, replay an older workspace, create a new one and round-trip a snapshot. An upgrade must never silently initialize a missing database.
- For deployment, follow [RELEASE-CHECKLIST.md](RELEASE-CHECKLIST.md). Recheck browser policy, caching and storage on the actual origin.

## Where to investigate regressions

| User-visible symptom          | Start with                                           | Reproduce before changing code                                                                                                     |
| ----------------------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| An old tab overwrites a draft | `src/app/workbench.ts`, `src/storage/session.ts`     | Open two tabs for one workspace. Type in the owner, reload immediately and verify the competing editor stays locked.               |
| A committed change disappears | `src/engine/blocks.ts`, `src/engine/adapter.ts`      | Back up the workspace first. Repeat the multi-block, truncate, reload and snapshot tests in a disposable workspace.                |
| A table or key is missing     | `src/engine/catalog.ts`, `src/features/Explorer.tsx` | Clear search, check the transaction state and compare the catalog before and after a quoted rename.                                |
| A result looks wrong          | `src/engine/adapter.ts`, `src/features/Results.tsx`  | Check the executed SQL, result set and filter. Inspect exact decimals, duplicate names, NULL and the display cap.                  |
| A grading verdict looks wrong | `src/content/evaluate.ts`, `src/content/library.ts`  | Record the problem ID and dataset version. Run the reference, a valid alternate and an incorrect solution across altered fixtures. |
| A release loads slowly        | `vite.config.ts`, `src/engine/db.worker.ts`          | Separate first initialization, reopen and warm execution. Check the generated cluster response and compare one browser at a time.  |

If a persistence regression is suspected, pause distribution of the affected build. Keep the affected browser profile intact and take a snapshot when possible. Reproduce with a copy. Older releases do not understand the new block format, so never point an older build directly at a new-format database. Restore a same-engine snapshot in a separate workspace and compare catalog and row counts before adopting a replacement.

## Follow-up opportunities

| Feature                           | Reason to consider                                          | Evidence needed before release                                                                   |
| --------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Result streaming or cursor paging | Explore larger tables without materializing a whole result. | Bounded memory profiles, cancellation and tests preserving script and transaction semantics.     |
| Visual plan comparison            | Teach indexing and scan costs.                              | Use PostgreSQL plan data and compare actual and estimated costs separately. Keep ANALYZE opt-in. |
| Named query collections           | Make a growing history easier to organize.                  | Test import, duplicate titles, backups and recovery without replacing a draft.                   |
| Guided schema migrations          | Help experienced users review complex table changes.        | Preview the exact DDL, validate dependencies and prove rollback with destructive cases.          |
| Additional locales                | Help new SQL learners work in their preferred language.     | Review with native speakers and test longer labels, screen readers and keyboard navigation.      |
