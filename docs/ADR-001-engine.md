# ADR 001 — PostgreSQL in a dedicated browser worker

Status: accepted.

Use PGlite 0.6.2, backed by WebAssembly. The same PostgreSQL planner, constraint engine and transaction behavior applies to manual SQL, generated SQL and practice fixtures. Use IndexedDB for browser durability and a single logical workspace lock across browser tabs.

The alternative of interpreting SQL in the UI cannot provide PostgreSQL transactions, catalog behavior, and SQLSTATE codes with the same fidelity. A hosted PostgreSQL API would introduce a service and would make offline workspaces dependent on network access.

Use `query` for single parameterized statements, `exec` for PostgreSQL scripts, and `dumpDataDir` for same-version binary snapshots. Use the pinned protocol helper to inspect ReadyForQuery. Use per-statement `rowCount` for DML because `affectedRows` in the pinned `exec` API accumulates across a batch.

[PGlite API](https://pglite.dev/docs/api) · [PGlite filesystems](https://pglite.dev/docs/filesystems) · [Vite runtime requirements](https://vite.dev/guide/)
