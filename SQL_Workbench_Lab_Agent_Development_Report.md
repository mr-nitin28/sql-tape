# SQL Workbench Lab
## Complete project report and agent-driven implementation blueprint

**Version:** 1.0 | **Date:** 8 December 2026 | **Status:** Proposed implementation specification, not an implemented application

**Product:** Browser-native PostgreSQL workbench, SQL learning environment, interview preparation and QA database testing lab.

## 1. Product objectives and scope

Deliver a desktop-first responsive website where learners can execute real SQL, create databases in the form of isolated local workspaces, build tables from scratch, edit columns and rows, practice with deterministic datasets and validate interview answers. No account, paid API, external AI, or database server is required for v1. The UI is inspired by professional workbenches but is not a MySQL emulator.

### Release scope

- Core: workspace creation, selection, deletion, reset, empty/predefined workspaces; real query execution, SQL editor tabs, selected/all execution, result sets, SQLSTATE errors, query history, schema explorer, table designer, CRUD and constraints, transactions, CSV/SQL import and export, persistence and recovery.
- Learning: guided lessons, topic filters, hints, reference answers, deterministic challenge evaluation, locally stored progress, timed assessments, QA scenarios.
- Advanced: views, indexes, triggers, supported functions/procedures, CTEs, window functions, execution plans, ER diagram, snapshots, offline caching, accessibility and responsive layouts.
- Out of scope: hosted user accounts, collaborative editing, connecting to production databases, full MySQL/SQL Server/Oracle dialects, arbitrary server administration, multi-user concurrency, remote code execution, cloud synchronization, AI-generated responses. Browser constraints and specific unsupported PostgreSQL features must be documented.

## 2. Technical architecture

| Layer | Decision |
|---|---|
| Frontend | React, TypeScript strict, Vite |
| UI | Tailwind CSS, shadcn/ui, Lucide React |
| Editor | Monaco Editor, local worker assets, schema-based completions |
| Database | @electric-sql/pglite (PostgreSQL WASM) |
| Execution | Dedicated worker per active workspace; one serialized database session |
| State | Zustand for UI only; database engine authoritative for data |
| Persistence | PGlite IndexedDB filesystem; separate app metadata database via idb |
| Grid | TanStack Table + TanStack Virtual |
| Validation / parsing | Zod; Papa Parse; SQL Formatter (formatting only) |
| Testing | Vitest, React Testing Library, Playwright, axe-core |
| Delivery | npm lockfile, GitHub Actions, static HTTPS hosting |

Use a current supported Node LTS meeting Vite's actual engine requirement; check official package metadata, then pin compatible exact versions and commit package-lock.json. Do not install redundant UI or SQL engine libraries. Use PostgreSQL itself for parsing and execution. Never represent SQLite or a JavaScript data filter as PostgreSQL.

```mermaid
flowchart TD
  UI[React workbench and learning UI] --> APP[Application services and state]
  APP --> RPC[Typed worker RPC and serialized queue]
  RPC --> DB[PGlite session]
  DB --> STORE[(IndexedDB workspace storage)]
  APP --> META[(Local metadata and progress)]
  SEED[Versioned deterministic SQL seeds] --> RPC
  APP --> EVAL[Challenge evaluator]
  EVAL --> TEMP[Disposable PGlite workers]
  DB --> RPC --> APP --> UI
```

Each named workspace maps to its own storage identifier, not to a promise of PostgreSQL CREATE DATABASE or cross-database connectivity. A single owner controls each persistent database; use Web Locks where available, with a tested alternative or refuse a second owner. Never allow two independent workers to write to the same IndexedDB path. Switch workspaces only after queued operations finish or explicit recovery; close old sessions and release locks. Fresh challenge sessions never share personal workspace storage. Persist app metadata separately; version it independently. User SQL must not be able to delete the metadata store through ordinary database commands.

## 3. Repository and module boundaries

```text
sql-workbench-lab/
  AGENTS.md                   # authoritative repository rules
  README.md
  package.json
  package-lock.json
  vite.config.ts
  tsconfig.json
  eslint.config.js
  .github/workflows/ci.yml
  public/                     # local static assets, manifest when offline ready
  docs/
    ARCHITECTURE.md
    ADR-001-engine.md
    SQL-COMPATIBILITY.md
    DATASETS.md
    SECURITY.md
    TEST-PLAN.md
    RELEASE-CHECKLIST.md
    HANDOFF.md
  src/
    app/                      # providers, routing, shell, error boundaries
    components/ui/            # reusable accessible primitives
    features/
      workspaces/             # lifecycle UI and service
      explorer/               # catalog tree and object details
      editor/                 # Monaco models, shortcuts, completions
      execution/              # toolbar, output, history, query controller
      results/                # result tabs, grid, export
      table-designer/         # schema form, SQL generation, apply
      record-editor/          # safe editable base-table view
      relationships/          # FK graph, read-only derived catalog
      learning/               # lessons and practice
      challenges/             # evaluator, assessment, scoring
      qa-lab/                 # defect datasets and scenarios
      settings/               # theme, limits, storage tools
    engine/
      db.worker.ts            # owns actual PGlite instance
      worker-client.ts        # RPC, timeouts, generation and lifecycle
      protocol.ts             # discriminated unions and validation
      adapter.ts              # engine-only integration boundary
      catalog.ts              # parameterized catalog queries
      transactions.ts        # session state and recovery
      errors.ts               # engine error normalization
      limits.ts
      snapshots.ts
    datasets/
      manifests.ts
      company/{schema.sql,seed.sql}
      ecommerce/{schema.sql,seed.sql}
      banking/{schema.sql,seed.sql}
      education/{schema.sql,seed.sql}
      healthcare/{schema.sql,seed.sql}
      software-qa/{schema.sql,seed.sql}
    content/{lessons,challenges,qa-scenarios}/
    storage/                  # app metadata, migrations, locks
    stores/                   # UI state only
    lib/                      # identifiers, CSV, typed value codecs
    styles/
    main.tsx
  tests/{unit,integration,e2e,fixtures}/
  scripts/{validate-content,validate-datasets}/
```

Dependencies flow from UI → application service → worker client → engine. No feature imports the raw PGlite instance. Workers do not access React state or DOM. Shared contracts are pure TypeScript. Avoid circular imports. Store fixtures outside production paths when not needed at runtime.

## 4. Setup and developer commands

```bash
npm create vite@latest sql-workbench-lab -- --template react-ts
cd sql-workbench-lab
npm install
npm install @electric-sql/pglite monaco-editor zustand @tanstack/react-table @tanstack/react-virtual zod idb papaparse sql-formatter lucide-react
npm install -D vitest @testing-library/react @testing-library/jest-dom @playwright/test @axe-core/playwright @types/papaparse prettier
npx playwright install
```

Configure Tailwind and shadcn using the official instructions for the selected compatible versions, not obsolete Tailwind setup commands. Use a Vite-native worker constructor (`new Worker(new URL('./db.worker.ts', import.meta.url), { type: 'module' })`), and Monaco's documented ESM worker integration. Verify production asset loading, not just development mode.

Define scripts: `dev`, `build`, `preview`, `lint`, `format:check`, `typecheck`, `test`, `test:integration`, `test:e2e`, `validate:datasets`, `validate:content`, `check`. `check` runs lint, typecheck, formatting, unit/integration tests, fixture validation and build. CI uses `npm ci`; E2E runs against a built preview with installed browsers. No secret `.env` is needed for v1.

## 5. Database engine and real-time execution

### Lifecycle

1. Create stable workspace UUID, acquire exclusive storage lock and launch worker.
2. Initialize PGlite in memory or with `idb://sql-lab-<uuid>`, wait for readiness. Create seed only for new workspace. Record completion after successful transactional initialization; detect incomplete initialization and require recovery, not silent reseed.
3. Load live catalog and publish ready state. Disable execution before ready.
4. Serialize requests per session; run exactly the submitted SQL text. Return actual fields, typed row values, affected rows if supplied, errors, warnings and wall-clock time.
5. Refresh catalog after successful execution and after recoverable failure when safe. Handle transactional changes correctly; if transaction is aborted, show recovery state and permit rollback. Do not make catalog calls that compound the error.
6. Persist committed data using engine filesystem semantics; only show saved after confirmed operation. Dispose cleanly when switching.

### Engine API mapping

- `.query(sql, params, options)` for known single statements and parameterized UI-generated operations; `.exec(sql, options)` for user scripts, including multiple statements. Verify row mode support for both with pinned library version. Never split scripts using `;` because quoted literals, dollar-quoted functions and comments can contain semicolons.
- Manual transaction controls use the same serialized session (`BEGIN`, `COMMIT`, `ROLLBACK`, `SAVEPOINT`). Do not automatically commit or roll back user scripts. For visual designer operations, use controlled atomic transactions only when session ownership/transaction state permits. Avoid nested transactions; if an explicit user transaction is open, require user resolution or use a documented savepoint strategy. Multi-statement scripts may have implicit transaction behavior; explain engine semantics instead of inventing per-statement durability.
- Use engine-supported error information: SQLSTATE, message, detail, hint, position where available. Never fabricate execution timing, affected count or missing metadata.
- Preserve column order and duplicate labels by using positional arrays rather than object key mapping. Preserve exact numerics, bigint and timestamps through type-aware codecs; distinguish SQL NULL, empty string, zero and false. Test custom parsers/raw representation against pinned API.
- After each request publish `idle | running | recovering | failed` and transaction state `none | active | aborted | unknown`. Verify whether reliable status is exposed; otherwise mark unknown, provide recovery and avoid unreliable SQL text heuristics. Reject stale messages using worker generation plus request ID.

### Suggested internal contracts (implement, do not assume these are library APIs)

```ts
type WorkspaceId = string;
type Scalar = null | string | number | boolean | { kind: string; value: string };
type Request = {
  id: string; workspaceId: WorkspaceId; generation: number;
} & (
  | { op: 'execute'; sql: string }
  | { op: 'query'; sql: string; params: unknown[] }
  | { op: 'catalog' }
  | { op: 'snapshot' }
  | { op: 'close' }
);
type ResultSet = {
  columns: { name: string; typeOid?: number }[];
  rows: Scalar[][];
  affectedRows?: number;
  truncated: boolean;
};
type Response = { id: string; generation: number } & (
  | { ok: true; data: unknown; elapsedMs: number }
  | { ok: false; error: { message: string; code?: string; detail?: string;
      hint?: string; position?: number } }
);
```

Refine `Response` into operation-specific discriminated variants; validate messages and enforce request limits. Snapshot transport can use Blob/ArrayBuffer. No synchronous blocking execution on main thread. PGlite is single-connection: editor tabs share that session and must explicitly communicate that transaction changes affect all tabs in a workspace.

### Limits and cancellation

Starting targets, to verify and tune: 1 MiB SQL text, 10 MiB import, 1,000 displayed rows per result, 5-second challenge query budget, 15-second interactive soft budget. A display cap is NOT an engine memory cap: query results can already be materialized by the library. Do not append LIMIT to arbitrary SQL or change user semantics. Evaluate supported cursor/streaming functionality for large results; if unavailable, document size limitations and apply worker resource recovery. Limit fixtures and test huge result behavior. Use supported statement timeout/cancellation only after browser tests prove behavior. A JS Promise timeout alone does not cancel WASM. If cancellation is unsupported, terminate the worker as a last resort, warn that uncommitted/recent writes may be lost, reopen safely and verify persistence. Do not guarantee durable recovery from forced termination. Prevent unbounded automatic retry. Browser tab close/clear can delete local data; backups are essential.

## 6. Database catalog and visual designer

Use `information_schema.tables`, `information_schema.columns`, `table_constraints`, `key_column_usage` plus `pg_catalog` for indexes, composite FK details, views, triggers, functions and materialized views. Identify objects by schema-qualified name, not name alone. Hide system schemas by default, never assume all user tables are in public. Parameterize filter values and use safe identifier quoting for generated SQL. Exclude dropped objects on refresh; show empty and error states.

```sql
SELECT table_schema, table_name, table_type
FROM information_schema.tables
WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
ORDER BY table_schema, table_name;
```

The visual table designer supports name/schema, columns, datatype/length/precision, nullability, primary key (including composite), unique, default, check and foreign keys with actions. UI supports add, rename, remove, type changes and constraints. Show generated SQL before apply; changes execute via worker. Quote identifiers by doubling embedded double quotes and surrounding with double quotes; use an allowlist of supported type specifications and validated parameters, not raw SQL concatenation. Treat default/check expressions as explicit SQL fields with preview and real engine validation. Warn about destructive or incompatible changes and preserve the existing form on errors. Never silently drop/recreate a populated table to alter it. Support ALTER USING in advanced editor when conversion requires it. Schema changes refresh autocomplete, tree, object details and ERD.

Record management: separate base-table editor from arbitrary query results. Only enable update/delete when a unique row identity is available (primary key or suitable unique non-null key). Parameterize values; identify rows using original key; verify affected count, handle conflicts and constraints. If no safe identity, make grid read-only and direct users to SQL. Arbitrary joins, computed fields, grouped results remain read-only. Insert forms honor defaults, generated columns and NULL. Never map a row index to an UPDATE predicate.

## 7. SQL coverage and compatibility

| Category | Expected support to test |
|---|---|
| DQL | SELECT, DISTINCT, WHERE, ORDER BY, LIMIT/OFFSET |
| DML | INSERT, UPDATE, DELETE, RETURNING, supported upserts |
| DDL | CREATE/ALTER/DROP/TRUNCATE TABLE, schemas, constraints |
| Joins | INNER, LEFT, RIGHT, FULL, CROSS, SELF |
| Aggregation | COUNT/SUM/AVG/MIN/MAX, GROUP BY, HAVING |
| Expressions | CASE, COALESCE, NULLIF, date, string, numeric |
| Subqueries | IN/EXISTS, correlated, scalar |
| Set operations | UNION/ALL, INTERSECT, EXCEPT |
| Advanced | WITH, recursive CTE, window functions, views, indexes |
| TCL | BEGIN, COMMIT, ROLLBACK, SAVEPOINT |
| Objects | Supported functions, triggers, procedures, EXPLAIN |
| DCL / admin | GRANT/REVOKE and role commands only where verified; no network security simulation |

SQL-COMPATIBILITY.md must record a runnable example, expected behavior, actual tested version, and supported/limited/unsupported status. Explain PostgreSQL vs MySQL differences (AUTO_INCREMENT vs identity, backticks vs double quotes, SHOW TABLES vs catalog, DATE_FORMAT vs to_char, etc.). Do not silently rewrite SQL to another dialect. No remote server filesystem, network access, production credentials or multi-user environment is offered.

## 8. Deterministic datasets and sample schema

| Dataset | Core entities | Proposed final target |
|---|---|---|
| Company | departments, employees, salary history, projects, assignments, attendance, locations, grades | 8 tables; 500+ total rows |
| E-commerce | customers, categories, products, orders, order_items, payments, returns, inventory, shipments, addresses | 10; 1,000+ |
| Banking | customers, branches, accounts, transactions, loans, repayments, account_types | 7; 500+ |
| Education | students, teachers, courses, enrollments, exams, results, departments | 7; 500+ |
| Healthcare | synthetic patients, doctors, departments, appointments, treatments, prescriptions, invoices, payments | 8; 500+ |
| Software QA | projects, builds, releases, testers, cases, defects, runs, results | 8; 500+ |

Targets are content requirements, not existing data. Start with Company and QA. Use fixed dates, stable IDs, explicit values or deterministic SQL generation; never random(), now(), external data or real personal details. Each manifest includes ID, version, dialect, schema/seed assets, expected table counts, FK checks, exercise IDs, intentional cases and checksum. Seed immutable source files; restore from exact dataset version. Validate counts and relations in a fresh real engine. Avoid accidental orphans in constrained tables; intentional defect scenarios use dedicated staging tables or deliberate missing constraints, explicitly described in manifests.

Minimal Company seed to prove architecture (expand after tests):

```sql
CREATE TABLE departments (
  dept_id integer PRIMARY KEY,
  name varchar(100) NOT NULL UNIQUE
);
CREATE TABLE employees (
  emp_id integer PRIMARY KEY,
  name varchar(100) NOT NULL,
  dept_id integer REFERENCES departments(dept_id),
  manager_id integer REFERENCES employees(emp_id),
  salary numeric(12,2) CHECK (salary >= 0),
  hired_on date NOT NULL
);
INSERT INTO departments VALUES
  (1,'Engineering'),(2,'QA'),(3,'HR'),(4,'Operations');
INSERT INTO employees VALUES
  (101,'Priya',1,NULL,85000,'2020-01-15'),
  (102,'Rahul',2,NULL,65000,'2021-04-12'),
  (103,'Neha',2,102,65000,'2022-07-01'),
  (104,'Aman',1,101,55000,'2023-02-10'),
  (105,'Kiran',NULL,NULL,NULL,'2024-06-01'),
  (106,'Riya',3,NULL,45000,'2024-06-01');
```

Cases include tied salaries, NULL salary, unassigned employee, empty department, self-join hierarchy, exact date boundaries and different groups. Validate seed count and second distinct salary (65000) in integration tests.

## 9. UI/UX specification

Desktop shell: top app bar (workspace selector, modes, theme, settings); left resizable explorer (new workspace, schema tree, tables, views, functions, indexes, triggers); central tabbed Monaco editor; compact toolbar (Run, Run Selection, Stop only if reliable, Format, Transaction, Save); lower resizable area (Result Sets, Messages, Execution History); bottom status (dialect, connection readiness, transaction state, duration, affected rows). Learning mode adds an optional task panel, not a crowded dashboard. Use subtle neutral surfaces, consistent typography, restrained accent, light/dark theme, no gratuitous gradients. Support keyboard navigation, focus rings, accessible names, screen-reader status, contrast and touch-friendly layout; collapse sidebar and stack panels on narrow screens. Use Alt/Option or documented platform-safe shortcuts; Ctrl/Cmd+Enter executes selection or active query per explicitly documented behavior. Run All uses full editor text. Avoid executing partial statements if selection is accidental; database errors remain genuine.

| Screen | Essential states |
|---|---|
| First launch | Empty workspace / dataset selection, loading, seed failure, retry |
| Workbench | Ready, running, empty result, multi-result, error, disconnected/recovery |
| Table designer | Draft, invalid field, SQL preview, applying, success, failure |
| Record editor | Read-only/no key, editable, conflict, constraint error |
| Learning | Not started, in progress, correct, incorrect, hint, completed |
| Assessment | Start, running, submitted, expired, interrupted |
| Storage | Local storage warning, quota error, backup, restore, reset confirmation |

ERD must derive relationships from actual catalog; start read-only, no hand-drawn fake FK links. Execution plans show actual EXPLAIN output; EXPLAIN ANALYZE executes statement and can mutate data, so clearly warn before invoking on non-read-only queries.

## 10. Learning, interviews and QA evaluation

Curriculum: fundamentals → filters → aggregations → joins → subqueries → DDL/DML → constraints → transactions → CTEs → window functions → indexing → QA scenarios. Release content targets: 200 guided exercises, 100 interview challenges and 30 QA scenarios, only count validated entries. Start with 20 exercises and 10 challenges before scaling. Each lesson has objective, syntax, sample SQL, explanation, exercise and expected behavior.

Challenge content contract (example):

```json
{
  "id": "company-second-highest-salary",
  "datasetId": "company",
  "datasetVersion": 1,
  "difficulty": "intermediate",
  "kind": "read",
  "prompt": "Return the second-highest distinct non-null salary as one row.",
  "referenceSql": "SELECT MAX(salary) FROM employees WHERE salary < (SELECT MAX(salary) FROM employees)",
  "comparison": { "ordered": false, "columns": "positional", "numeric": "exact" },
  "fixtureIds": ["base", "different-salaries", "one-distinct-salary"],
  "hints": ["Exclude the maximum salary before finding the next maximum."],
  "explanation": "Tied salaries do not create a distinct rank."
}
```

Evaluator rules: execute reference and submission in separate fresh sessions initialized from identical fixture versions. Compare field count, required labels if specified, typed values, row multiplicity and ordering only when required; unordered comparison uses canonical typed row multisets, not sets. Do not coerce NULL/empty string or exact decimals to floating point. Apply task-specific numeric tolerance only if documented. For DML/DDL compare affected database state, constraints, indexes and protected tables using manifest assertions; reject unintended changes. For read tasks use verified read-only transactions/permissions where supported, and disposable sessions regardless. Enforce per-fixture time and bounded data. Infrastructure errors are not wrong answers. Client-side references/fixtures can be inspected, so this is practice validation, not secure high-stakes proctoring. Finite fixtures cannot prove semantic equivalence for all possible inputs. Provide alternate solution explanations. Fixed assessment score: correct / attempted and correct / total, clearly labeled; timer based on deadline timestamp, not decrement count; document refresh/background handling.

QA lab examples: duplicate emails in staging; missing required data; orphan order records in deliberately unconstrained staging; amount mismatch; incorrect status transitions; failed rollback; FK and check constraint validation; UI/API-to-database consistency with supplied synthetic payloads. Scenario includes requirement, fixture, expected anomaly, task, reference SQL, fix verification and explanation. No live production system.

## 11. Persistence, reset, snapshots and import/export

- App metadata schema: workspaces (UUID, title, source dataset/version, storage mode, createdAt, lastOpenedAt, state), query tabs (UUID, workspaceId, text, selection), history (query, timestamp, outcome, duration), progress (challenge version, attempts, status), settings, snapshot metadata. Bound history (e.g. 500 entries) and provide clear/delete options. No query telemetry by default.
- Reset requires confirmation and ideally optional backup. Initialize a new storage generation from seed/empty source, verify it, atomically switch metadata pointer, close old session and remove old storage only via supported cleanup. On failure retain previous generation. Deletion clears associated data after confirmation; no silent data loss.
- Binary snapshot: PGlite `dumpDataDir()` and compatible `loadDataDir` restore into fresh storage. Record engine version and dataset metadata; verify compatibility and integrity before swapping. Snapshot is not a universal PostgreSQL backup. SQL export via compatible pglite-tools pg_dump if verified, using an import-compatible format; otherwise clearly restrict to table data/schema export with tested round trip. Do not claim full backup on partial export.
- CSV import: preview header mapping and type conversions; use parameterized inserts in batches and atomic transaction, report bad row numbers; cap file and rows; never silently coerce invalid values. SQL import: show dialect and destructive script warning; execute via same worker with engine semantics. CSV export: preserve escaping, headers, NULL convention; offer spreadsheet-safe formula escaping by default, with clear raw export option. Truncated results must be labeled, not exported as complete results.
- Offline: bundle WASM, Monaco and content locally; service worker cache versioned immutable assets only after successful load. Test offline reload and updates. Do not activate a new application/engine version mid-transaction; require safe reload. Local browser storage is not cloud backup and may be evicted or cleared.

## 12. Security, performance and observability

Never send practice data to an external service by default. No production credentials, personal records, remote database connections or secrets. Render database text as text, never raw HTML. Treat imported SQL as untrusted and run within disposable or explicitly selected sandbox; disallow external integrations and unneeded extensions. Review WASM filesystem exposure, app CSP and worker asset policies; don't add unsafe-eval or broad network permission without a documented requirement. Audit dependencies and licenses. Browser isolation is a design constraint, not a verified security guarantee. No unverified claims of complete sandboxing. Keep explicit storage and destructive operation warnings. Limit untrusted import, query, fixture and result sizes. Workers improve UI responsiveness but cannot guarantee unlimited resources. Avoid logging SQL values in telemetry. Local debug logs use bounded sanitized metadata.

Performance acceptance targets (proposed, benchmark on a documented reference device/browser): warm query on 1,000-row seed median under 150 ms; cold start under 5 seconds on stated test network/device; typing remains responsive during long query; result rendering virtualized at 1,000 rows; no sustained memory growth after 20 workspace switches. Record actual p50/p95 and failing targets, not invented numbers. Lazy load learning/ERD modules and unused datasets; measure production bundle sizes. Test Chromium, Firefox and WebKit where PGlite storage/WASM support works; document unsupported browser behavior rather than pretending parity.

## 13. Agentic development workflow

Use one coordinator and specialized agents. A single coding agent may act in these roles sequentially. Do not assume an IDE offers simultaneous agents; coordinate through repository files and Git, not shared unstaged edits.

| Agent | Ownership and output |
|---|---|
| A0 Coordinator / architect | ADRs, contracts, backlog, phase gates, dependency decisions, integration |
| A1 Foundation | Repo, Vite, TypeScript, styles, quality tooling, CI |
| A2 Database engine | Worker, RPC, PGlite adapter, execution, catalog, locks, transactions, recovery |
| A3 Workbench UI | Shell, Monaco, query tabs, results, explorer, accessibility |
| A4 Database management | Designer, record edits, ERD, safe SQL generation |
| A5 Data/content | Versioned fixtures, lessons, interview challenges, QA scenarios |
| A6 Evaluation/persistence | Challenge isolation, scoring, snapshots, import/export, offline |
| A7 Independent QA/security | Regression, edge cases, browser tests, resource/security review |
| A8 Release | Production build, deployment, docs, smoke test, handoff |

Parallelize only after contracts stabilize: A3 can use typed development fixtures isolated from production, A5 can develop fixture schemas; A2 owns engine contracts. A4 and A6 integrate after A2 proves real execution. Use separate branches/worktrees, small commits, reviewed merges, and CI gates. Never allow multiple agents to rewrite the same shared contract concurrently. Independent QA should not merely copy expected outputs from implementation.

### Phase gates

| Phase | Deliverables | Exit criteria |
|---|---|---|
| 0: architecture | ADR, repo rules, pinned stack, feasibility spike | Browser WASM works in production build; SQL create/insert/select/alter verified; persistence, transactions and worker tested |
| 1: foundation | Shell, tooling, contracts, CI | Clean install, lint, typecheck, tests, build |
| 2: engine | Worker, sessions, real SQL, errors, catalog | SQLSTATE, multi-statement, transactions, duplicate labels, isolation, reload verified |
| 3: core workbench | Editor, grid, tree, history, workspace controls | User can create table, add column, insert/update/delete, inspect result and reset end-to-end |
| 4: database tools | Designer, row editor, ERD, import/export, snapshots | Generated DDL validated; safe row edits; restore round trip; FK graph matches actual catalog |
| 5: learning | Datasets, guided lessons, evaluator, interviews and QA | Every published reference executes; alternate solutions accepted; known wrong solutions rejected; progress works |
| 6: hardening | Accessibility, limits, failure recovery, offline, security | Browser test matrix, resource benchmarks, quota/cancellation and recovery tested; documented limitations |
| 7: release | Deployment, docs, final QA, CI artifact | Built site smoke tests, no open release-blocking defects, reproducible install and deployment |

For each task: inspect repo → read authoritative docs → propose smallest change → implement → write tests → run relevant checks → inspect actual output → fix regressions → record evidence → hand off. If blocked, record blocker, reproduction and decision; do not mark done. Agents must not delete existing working behavior or modify test expectations just to pass. No TODO or placeholder in required flows. Update `docs/HANDOFF.md` with phase, commit, files, commands, results, known limitations and next task.

## 14. QA acceptance matrix

| ID | Scenario | Expected |
|---|---|---|
| DB-01 | New empty workspace, CREATE TABLE, INSERT, SELECT | Actual rows and schema visible |
| DB-02 | ALTER ADD/DROP/RENAME column, rename table | Tree and autocomplete update |
| DB-03 | Duplicate primary key, invalid FK, NOT NULL | Real constraint error, no false success |
| DB-04 | BEGIN, UPDATE, ROLLBACK then SELECT | Original committed data returned |
| DB-05 | Savepoint then rollback to savepoint | Correct partial rollback |
| DB-06 | Syntax error in explicit transaction then rollback | Aborted state and recoverable session |
| DB-07 | Multi-statement script with quoted semicolon / function | Correct engine parsing and result sets |
| DB-08 | Duplicate result labels, NULL, bigint, numeric | No columns lost or precision corruption |
| DB-09 | Create in A, switch to B and refresh | Independent data; A persists |
| DB-10 | Open same workspace in another browser tab | No simultaneous independent writer |
| UI-01 | Visual create/edit table with quoted names | Valid SQL, real schema refresh |
| UI-02 | Update base row with key; joined output edit | Correct row changed; join read-only |
| IO-01 | CSV with commas, quotes, invalid row | Correct parsing or atomic rejection |
| IO-02 | Snapshot and restore after edits | Exact supported state restored |
| IO-03 | Quota error/reset failure | Old workspace preserved, clear error |
| CH-01 | Alternate correct query with unordered output | Pass |
| CH-02 | Hardcoded base answer, duplicate/NULL mismatch | Fail relevant fixture |
| CH-03 | Candidate mutates protected table | Reject; personal workspace untouched |
| PERF-01 | Long query / huge result | Responsive UI, documented timeout/recovery |
| SEC-01 | HTML/script-like cell and CSV formula | Text rendered safely, safe export option |
| OFF-01 | Reload offline after successful install | Assets and local data available if supported |
| A11Y-01 | Keyboard-only execution and dialog navigation | Visible focus, announced feedback |

Unit tests: SQL identifier quoting, type validation, comparison, state machines, codecs, CSV. Integration tests: real PGlite, seed invariants, actual SQL, DDL, rollback, catalog, evaluator. Browser E2E: built app with actual WASM, local persistence, multi-tab locks, import/export, recovery, accessible interaction. Node-only PGlite tests are not proof of browser persistence. Define P0/P1 release blockers: data corruption, wrong SQL results, invalid scoring, loss of isolation, core flow crash, major security/accessibility defect. Every release-blocking defect closed or explicitly remove affected feature from release scope. Proposed coverage target 85% for engine/validation utilities, not a substitute for behavior tests.

### Mandatory golden-path script (execute on empty workspace)

```sql
CREATE TABLE students (id integer PRIMARY KEY, name text NOT NULL, marks integer CHECK (marks BETWEEN 0 AND 100));
INSERT INTO students VALUES (1,'Asha',80),(2,'Ravi',60);
ALTER TABLE students ADD COLUMN city text DEFAULT 'Agra';
UPDATE students SET marks = 90 WHERE id = 1;
SELECT * FROM students ORDER BY id;
```
Expected rows: (1,Asha,90,Agra), (2,Ravi,60,Agra). Then separately execute `BEGIN;`, `DELETE FROM students WHERE id=2;`, `ROLLBACK;`, and `SELECT COUNT(*) FROM students;` → 2. Add a duplicate ID → genuine SQLSTATE 23505. Rename table and confirm explorer refresh. Reload browser → committed data persists. Open separate workspace → table absent. Reset original → table absent if empty source. These are required automated acceptance tests, not claimed execution results.

## 15. Deployment and definition of done

Static deploy: `npm ci`, `npm run check`, `npm run test:e2e`, `npm run build`; publish `dist/` to selected HTTPS host with SPA fallback if router needs it. Validate WASM MIME type, worker loading, base path, cache headers and CSP. Prefer immutable asset caching, short-lived HTML; verify service-worker upgrade and rollback. No server environment secrets. Free tier availability depends on provider terms/limits; development, domain and optional hosting costs excluded. Deployment is complete only when production URL and commit SHA are recorded and smoke tests run on deployed build. Provide local instructions and known browser/dialect limits.

Definition of done: actual core operations pass browser E2E; no mock responses on production path; all listed release features have verified tests; fixture counts/answers validated; real errors displayed; persistent state and reset verified; accessibility and security review completed; documentation accurate; production build reproducible; release report shows test totals, failures, benchmarks, limitations and explicit scope changes. Do not claim production ready based solely on generated code or screenshots.

## 16. Master prompt — paste into your coding agent

```text
Act as the lead software architect and implementation coordinator for SQL Workbench Lab. Read this report and the repository AGENTS.md as the project specification. Build a real working browser-based PostgreSQL workbench, not a UI demonstration.

First inspect the repository. If empty, bootstrap React + TypeScript + Vite. Verify official documentation and compatible dependencies, lock versions, create ADRs, and implement a minimal browser PGlite worker spike. Prove real CREATE TABLE, INSERT, SELECT, ALTER TABLE, transactions, and IndexedDB persistence in a production build before building the full UI.

Implement the phases in Section 13 in dependency order. Assign agent roles where supported; otherwise operate sequentially in those roles. Use explicit typed contracts, isolated workspaces, actual SQL execution, deterministic seed files, and a professional workbench UI. Use the database catalog as the source of truth. Never fake query results or mark controls functional unless they work. Support empty/predefined/custom workspaces and both visual and manual schema management. Keep challenge evaluation separate from user workspace data.

For every phase: inspect, implement, test, run lint/typecheck/build as appropriate, run actual browser tests for affected behavior, record commands and evidence, resolve failures, and update docs/HANDOFF.md. Do not skip dependency gates. Do not silently change requirements, delete existing functionality, bypass tests, introduce paid services, or use external AI/database APIs. If a feature is not supported in the pinned PGlite runtime, document it and provide an honest limited behavior. Never pretend compatibility with MySQL. Prefer simpler robust implementations over unnecessary abstractions.

Use the acceptance matrix and golden-path script as hard requirements. Verify security, accessibility, recovery, storage and performance. Do not publish or commit secrets. Do not claim work has completed until there is evidence. At final handoff provide actual file tree, setup/run commands, feature status, test results, measured performance, known limitations, deployment instructions and release status. If deployment access is unavailable, deliver a tested local build and explicitly say deployment is pending.

Start with Phase 0. Record architecture decisions and prove the engine in the browser. Then progress through each gate without unnecessary confirmations, except when destructive external actions or missing permissions require user approval.
```

### Reusable agent task contract

```text
Task: [phase + task ID]
Role: [agent role]
Inputs: [spec sections, approved contracts, existing files]
Allowed ownership: [files/modules]
Deliverables: [code, tests, docs]
Acceptance: [specific observable behavior and tests]
Constraints: real engine; no mocks on production path; no unrelated rewrites
Evidence: changed files, commands run, actual results, blockers, next steps
```

## 17. Primary technical references

Verified documentation for architecture, not evidence of an implemented project:
- PGlite getting started and single-connection model: https://pglite.dev/docs/
- PGlite API (query, exec, transactions and dumps): https://pglite.dev/docs/api
- PGlite persistence filesystems: https://pglite.dev/docs/filesystems
- PGlite SQL export tools: https://pglite.dev/docs/pglite-tools
- Monaco editor and ESM/Vite worker integration: https://github.com/microsoft/monaco-editor/blob/main/docs/integrate-esm.md
- PostgreSQL documentation: https://www.postgresql.org/docs/current/

**Final note:** This is a proposed build specification and agent workflow, not a completed repository or a validated release. Version choices, performance targets, dataset counts, browser support and advanced SQL feature support must be proven during implementation. The strongest priority is real engine correctness, not feature count.
