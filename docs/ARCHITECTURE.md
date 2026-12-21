# Architecture

React renders the application and Zustand holds workbench view state. Monaco uses a bundled PostgreSQL tokenizer and obtains completion entries from the active catalog. The result table uses TanStack Table and virtualizes rows with TanStack Virtual.

```text
src/app/               Session orchestration, React shell, workbench state
src/components/        Monaco integration and accessible controls
src/features/          Explorer, records, designer, results, learning and settings
src/engine/            Validated RPC, serialized worker, PGlite adapter and catalog
src/storage/           IndexedDB metadata, workspace ownership and snapshots
src/datasets/          Versioned SQL fixture assets and manifests
src/content/           Lessons, interview and QA prompts, fixtures and grading
src/lib/               Identifiers and CSV codecs
tests/                 Unit, engine/content integration and browser tests
```

The worker processes RPC requests in order. PostgreSQL parses complete scripts through PGlite's simple query protocol. Generated statements and submissions use the extended query protocol where appropriate. The adapter preserves positional columns and exact textual representations for bigint, decimal, JSON, timestamps and arrays. PostgreSQL's ReadyForQuery status distinguishes autocommit, active transactions, and failed transactions. Catalog queries pause in an aborted transaction.

A browser Web Lock is held for the workspace's logical ID. Each workspace owns an IndexedDB storage generation with a random name. Initialization and replacement build a new generation, open its catalog, and commit the metadata pointer before deleting the old generation. A missing persistent store requires reset or restore. The app metadata database stores drafts, settings, and progress independently.

## Storage and performance

- Existing `sql-lab-<uuid>` generations still use PGlite’s original IndexedDB filesystem. New `sql-lab-blocks-<uuid>` generations use the pinned PGlite MemfsFrontendFS with the IndexedDB backend in `src/engine/blocks.ts`. Reset and snapshot restore use a new generation. A compatible version 1 Subscriptions, E-commerce, Banking, Education, Healthcare or Software QA lab can also expand on first open. Company and empty workspaces keep their prior behavior.
- With the workspace lock held, the app compares the live public table definitions against the pinned version 1 catalog and checks for conflicting IDs, rules, row security and inheritance. It asks the source worker for a snapshot. A separate worker opens that snapshot in a fresh generation and inserts only the new rows. The storage pointer and version switch together after success. Failure leaves the source available. Explicit restores are marked to preserve their snapshot contents across reloads.
- The app keeps draft history under the logical workspace ID. A pending page-exit edit is recovered from the storage generation that existed before the upgrade.
- The worker loads the files into memory on open. The backend stores a directory or file header at compound key `[path, -1]` and 256 KiB data blocks at `[path, index]`. Missing ranges in sparse files read as zero. Each tracked flush writes the ordered directory changes, WAL, data and control files in one strict IndexedDB transaction. Truncation deletes obsolete blocks and shortens the final block. Successful flushes await the transaction. Failed transactions leave pending changes for the filesystem to retry. Unchanged files need no directory-wide reconciliation.
- In production the build creates an empty, compressed cluster using the pinned engine. Fresh storage and disposable grading sessions can reuse its bytes. The worker validates the content hash in its filename before use. A missing or invalid template falls back to local initialization. Reopened databases use their own persistent storage. An explicit snapshot takes precedence over a template. The service worker includes the template in the offline cache.
- The editor batches draft writes over a maximum of 180 ms while typing. Tab actions and query history updates request an immediate save. Workspace switching waits for the last draft write. A hidden page requests a flush. On page exit, a pending active edit can also be copied to session storage for the same database generation. After a reload, only the lock owner can restore that text. If the stored text changed independently, the recovery opens separately. No automatic query uses a draft.
- React limits explorer and output subscriptions. A draft change marks the last output as belonging to earlier SQL. Filters operate on the displayed rows or bounded history, preserving PostgreSQL results and their original counts.

The performance trade-offs are an additional compressed asset for fresh production startups and in-memory reconstruction of stored files. The database is still best suited to small, local workspaces. Recheck both the new and legacy paths when upgrading PGlite.

## Practice and offline operation

Interview practice keeps a library of 600 medium questions on version 2 data. The 117 earlier questions keep their IDs in Classic. The current workspace supplies only the initial dataset choice. Filtering, grading and viewing an answer do not open another saved workspace or require its lock. Timed assessments store an ordered list of question IDs, allowing older assessments to resume. Each question has a separate in-memory draft. Timed drafts use a separate key from ordinary practice drafts.

The practice panel uses one disposable worker per active dataset and version. Its initial catalog supplies table details. The typed `practicePreview` operation accepts an exercise ID, looks up the bundled SQL and rolls back the transaction after collecting its result. The worker rejects previews on persistent databases. Changing questions reuses the practice database. Switching datasets or leaving the page terminates the preview worker. The answer checker runs submitted SQL separately.

Medium write exercises compare both the returned rows and the final data and schema. The state check allows up to 5,000 rows per table because some expanded fixtures exceed the original 2,000-row limit. The query result comparison is still capped at 2,000 rows. Only the learner's first result can be displayed. Alternate records remain separate from that output.

Challenge evaluation uses a disposable worker and independently initialized candidate and reference databases. Read questions run in read-only transactions. Write questions compare the resulting catalog and rows across fixture tables. Exact numerics are compared without floating-point conversion. Unordered results compare row multisets. Candidate timeouts enforced by the worker boundary are reported as infrastructure failures.

The service worker caches successful build assets on its own scope. Updates activate after the old app's controlled clients close. A service worker and its cache may be disabled or evicted by browser settings.
