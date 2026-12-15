import { memo, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { getCoreRowModel, useLegacyTable } from "@tanstack/react-table/legacy";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  AlertCircle,
  Check,
  CalendarDays,
  Braces,
  ToggleLeft,
  CircleCheck,
  Maximize2,
  Minimize2,
  ChevronDown,
  Clock3,
  Download,
  Hash,
  Lightbulb,
  Table2,
  Search,
  X,
  RotateCcw,
  Terminal,
  Type,
} from "lucide-react";
import {
  addTab,
  clearHistory,
  show,
  useWorkbench,
  runSql,
} from "../app/workbench";
import { IconButton } from "../components/ui";
import { errorAdvice, locateError } from "../lib/diagnostics";
import type { Panel } from "../app/workbench";
import type { Result, Value } from "../engine/protocol";
import { csvText, download } from "../lib/csv";

const numericTypes = new Set([20, 21, 23, 26, 700, 701, 1700]);
const columnTypes: Record<number, string> = {
  16: "boolean",
  20: "bigint",
  21: "smallint",
  23: "integer",
  25: "text",
  700: "real",
  701: "double",
  1043: "varchar",
  1082: "date",
  1114: "timestamp",
  1184: "timestamptz",
  1700: "numeric",
  2950: "uuid",
  3802: "jsonb",
  114: "json",
  1083: "time",
  1266: "timetz",
};

const dateTypes = new Set([1082, 1083, 1114, 1184, 1266]);
function fieldIcon(oid: number) {
  if (numericTypes.has(oid)) return Hash;
  if (dateTypes.has(oid)) return CalendarDays;
  if (oid === 16) return ToggleLeft;
  if (oid === 114 || oid === 3802) return Braces;
  return Type;
}

function oidForDataType(dataType?: string): number | undefined {
  if (!dataType) return undefined;
  const normalized = dataType.toLowerCase();
  if (/^(smallint|integer|int|int2|int4)\b/.test(normalized)) return 23;
  if (/^(bigint|int8)\b/.test(normalized)) return 20;
  if (/^(numeric|decimal|real|double precision|float)/.test(normalized))
    return 1700;
  if (/^boolean\b/.test(normalized)) return 16;
  if (/^date\b/.test(normalized)) return 1082;
  if (/^timestamp with time zone\b|^timestamptz\b/.test(normalized))
    return 1184;
  if (/^timestamp/.test(normalized)) return 1114;
  if (/^time/.test(normalized)) return 1083;
  if (/^jsonb\b/.test(normalized)) return 3802;
  if (/^json\b/.test(normalized)) return 114;
  if (/^uuid\b/.test(normalized)) return 2950;
  return undefined;
}

export function DataGrid({
  result,
  onRow,
  allowSelection = false,
  filtered = false,
  columnHints,
}: {
  result: Result;
  onRow?: (row: Value[]) => void;
  allowSelection?: boolean;
  filtered?: boolean;
  columnHints?: { name: string; dataType: string }[];
}) {
  const effectiveOid = (typeOid: number, index: number) =>
    (typeOid === 25
      ? oidForDataType(columnHints?.[index]?.dataType)
      : undefined) ?? typeOid;
  const scroll = useRef<HTMLDivElement>(null);
  const columns = useMemo(
    () =>
      result.columns.map((column, index) => ({
        id: String(index),
        accessorFn: (row: Value[]) => row[index],
      })),
    [result.columns],
  );
  const table = useLegacyTable({
    data: result.rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });
  const rows = table.getRowModel().rows;
  const virtual = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scroll.current,
    estimateSize: () => 34,
    overscan: 9,
    initialRect: { width: 800, height: 360 },
  });
  const items = virtual.getVirtualItems();
  const width = result.columns.length + (allowSelection ? 2 : 1);
  return (
    <div
      className="grid-scroll"
      ref={scroll}
      tabIndex={0}
      aria-label="Scrollable result rows"
    >
      <table
        className="data-grid"
        aria-label="Query result"
        aria-rowcount={rows.length + 1}
      >
        <thead>
          <tr aria-rowindex={1}>
            <th className="row-index" scope="col">
              #
            </th>
            {result.columns.map(({ name, typeOid }, index) => {
              const resolvedOid = effectiveOid(typeOid, index);
              const Icon = fieldIcon(resolvedOid);
              return (
                <th
                  scope="col"
                  className={
                    numericTypes.has(resolvedOid) ? "numeric" : undefined
                  }
                  key={index}
                  title={
                    columnHints?.[index]?.dataType ??
                    columnTypes[resolvedOid] ??
                    `PostgreSQL OID ${resolvedOid}`
                  }
                >
                  <span className="field-label">
                    <Icon />
                    {name || "(unnamed)"}
                  </span>
                </th>
              );
            })}
            {allowSelection && <th scope="col">Actions</th>}
          </tr>
        </thead>
        <tbody>
          {items[0]?.start > 0 && (
            <tr aria-hidden="true">
              <td
                colSpan={width}
                className="spacer"
                style={{ height: items[0].start }}
              />
            </tr>
          )}
          {items.map((item) => {
            const row = rows[item.index];
            return (
              <tr key={row.id} aria-rowindex={item.index + 2}>
                <td className="row-index">{item.index + 1}</td>
                {row.getVisibleCells().map((cell, columnIndex) => {
                  const value = cell.getValue() as Value;
                  const oid = effectiveOid(
                    result.columns[columnIndex].typeOid,
                    columnIndex,
                  );
                  return (
                    <td
                      key={cell.id}
                      className={
                        numericTypes.has(oid)
                          ? "numeric"
                          : dateTypes.has(oid)
                            ? "date"
                            : undefined
                      }
                      title={value === null ? "SQL NULL" : String(value)}
                    >
                      {value === null ? (
                        <span className="null-value">NULL</span>
                      ) : value === "" ? (
                        <span className="empty-value" aria-label="Empty string">
                          ''
                        </span>
                      ) : typeof value === "boolean" ? (
                        <span className="bool-value" data-bool={String(value)}>
                          {String(value)}
                        </span>
                      ) : (
                        String(value)
                      )}
                    </td>
                  );
                })}
                {allowSelection && (
                  <td>
                    <button
                      type="button"
                      className="text-button"
                      onClick={() => onRow?.(row.original)}
                      aria-label={`Edit row ${item.index + 1}`}
                    >
                      Edit
                    </button>
                  </td>
                )}
              </tr>
            );
          })}
          {items.length > 0 && (
            <tr aria-hidden="true">
              <td
                colSpan={width}
                className="spacer"
                style={{
                  height: Math.max(
                    0,
                    virtual.getTotalSize() - items[items.length - 1].end,
                  ),
                }}
              />
            </tr>
          )}
        </tbody>
      </table>
      {rows.length === 0 && (
        <p className="empty-inline">
          {filtered
            ? "No loaded rows match this filter."
            : "The query returned no rows."}
        </p>
      )}
    </div>
  );
}

export const panelTabs = [
  { id: "results", title: "Results", icon: Table2 },
  { id: "messages", title: "Messages", icon: Terminal },
  { id: "history", title: "History", icon: Clock3 },
] as const;

export const Results = memo(function Results({
  expanded,
  toggleOutput,
}: {
  expanded: boolean;
  toggleOutput: () => void;
}) {
  const {
    execution,
    error,
    history,
    busy,
    slow,
    panel,
    selectedSet,
    storageNote,
    state,
    mode,
    lastRun,
    changed,
  } = useWorkbench(
    useShallow(
      ({
        draft,
        execution,
        error,
        busy,
        slow,
        panel,
        selectedSet,
        storageNote,
        state,
        mode,
        lastRun,
      }) => ({
        execution,
        error,
        history: draft.history,
        busy,
        slow,
        panel,
        selectedSet,
        storageNote,
        state,
        mode,
        lastRun,
        changed:
          !!lastRun?.tab &&
          draft.tabs.find((tab) => tab.id === draft.current) !== lastRun.tab,
      }),
    ),
  );
  const [search, setSearch] = useState<{
    target: Result | "history";
    value: string;
  }>();
  const results = execution?.results ?? [];
  const original = results[selectedSet];
  const target = panel === "history" ? "history" : original;
  const searching = !!search && search.target === target;
  const value = searching ? search.value : "";
  const filter = value.trim().toLowerCase();
  const result = useMemo(() => {
    if (!filter || !original || panel !== "results") return original;
    return {
      ...original,
      rows: original.rows.filter((row) =>
        row.some((cell) =>
          String(cell === null ? "NULL" : cell)
            .toLowerCase()
            .includes(filter),
        ),
      ),
    };
  }, [filter, original, panel]);
  const matches = useMemo(
    () =>
      panel === "history" && filter
        ? history.filter(
            (entry) =>
              entry.sql.toLowerCase().includes(filter) ||
              entry.error?.toLowerCase().includes(filter),
          )
        : history,
    [history, filter, panel],
  );
  const location = lastRun && locateError(lastRun.sql, error?.position);
  const advice = errorAdvice(error?.code);
  const searchLabel =
    panel === "history" ? "Search history" : "Filter loaded rows";
  function setPanel(value: Panel) {
    setSearch(undefined);
    show({ panel: value });
  }
  return (
    <section className="results-panel" aria-label="Query output">
      <div className="panel-toolbar">
        <div className="panel-tabs" aria-label="Output views">
          {panelTabs.map(({ id, title, icon: Icon }) => (
            <button
              type="button"
              key={id}
              aria-pressed={panel === id}
              onClick={() => setPanel(id)}
            >
              <Icon />
              {title}
              {id === "results" && result?.columns.length > 0 && (
                <span className="count-badge" aria-hidden="true">
                  {(panel === "results" && filter
                    ? result.rows.length
                    : result.rowCount
                  ).toLocaleString()}
                </span>
              )}
              {id === "messages" && error && (
                <span className="error-dot" aria-label="error" />
              )}
            </button>
          ))}
        </div>
        <div className="output-actions">
          {((panel === "history" && history.length > 0) ||
            (panel === "results" && result?.columns.length > 0)) && (
            <IconButton
              label={searching ? "Close filter" : searchLabel}
              className="icon-button filter-button"
              aria-expanded={searching}
              onClick={() =>
                setSearch(searching ? undefined : { target, value: "" })
              }
            >
              {searching ? <X /> : <Search />}
              <span>
                {searching
                  ? "Close"
                  : panel === "history"
                    ? "Search"
                    : "Filter"}
              </span>
            </IconButton>
          )}
          {panel === "results" && result?.columns.length > 0 && (
            <details className="dropdown output-export">
              <summary
                className="button small"
                aria-label={filter ? "Export matches" : "Export CSV"}
                title={filter ? "Export matches" : "Export CSV"}
              >
                <Download />{" "}
                <span>{filter ? "Export matches" : "Export CSV"}</span>
                <ChevronDown size={13} />
              </summary>
              <div
                className="dropdown-content right"
                onClick={(event) => {
                  event.currentTarget.closest("details")!.open = false;
                }}
              >
                <button
                  onClick={() =>
                    download(
                      new Blob([csvText(result)], { type: "text/csv" }),
                      "sql-result.csv",
                    )
                  }
                >
                  Spreadsheet-safe CSV
                </button>
                <button
                  onClick={() =>
                    download(
                      new Blob([csvText(result, false)], { type: "text/csv" }),
                      "sql-result-raw.csv",
                    )
                  }
                >
                  Raw CSV
                </button>
                {(result.truncated || filter) && (
                  <small>
                    Exports {result.rows.length} displayed rows only.
                  </small>
                )}
              </div>
            </details>
          )}
          {panel === "history" && history.length > 0 && (
            <button
              className="button small"
              onClick={() => {
                setSearch(undefined);
                clearHistory();
              }}
              aria-label="Clear history"
              title="Clear history"
            >
              <RotateCcw />
              <span>Clear history</span>
            </button>
          )}
          <span className="tool-divider" />
          <IconButton
            label={expanded ? "Restore split view" : "Expand results"}
            onClick={toggleOutput}
          >
            {expanded ? <Minimize2 /> : <Maximize2 />}
          </IconButton>
        </div>
      </div>
      {searching && panel !== "messages" && (
        <div className="filter-strip">
          <input
            autoFocus
            type="search"
            aria-label={searchLabel}
            placeholder={searchLabel}
            value={value}
            onChange={(e) => setSearch({ target, value: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.stopPropagation();
                setSearch(undefined);
              }
            }}
          />
          <span role="status">
            {panel === "history" ? matches.length : result?.rows.length} of{" "}
            {panel === "history" ? history.length : original?.rows.length}{" "}
            {panel === "history" ? "queries" : "loaded rows"}
          </span>
        </div>
      )}
      {panel !== "history" &&
        lastRun &&
        (execution || error) &&
        (changed ||
          lastRun.kind === "selection" ||
          lastRun.kind === "script" ||
          lastRun.kind === "plan") && (
          <div className="output-source">
            <span>
              {lastRun.kind === "script"
                ? "Imported SQL file"
                : lastRun.kind === "selection"
                  ? "Selection"
                  : lastRun.kind === "plan"
                    ? "Query plan"
                    : "Last run"}
              {lastRun.tab && lastRun.kind !== "script"
                ? " · " + lastRun.tab.title
                : ""}
              {changed ? " · Editor changed" : ""}
            </span>
            <button
              className="text-button"
              disabled={mode !== "ready"}
              onClick={() => addTab(lastRun.sql, "Executed SQL")}
            >
              Open executed SQL
            </button>
          </div>
        )}
      {panel === "results" && (
        <>
          {results.length > 1 && (
            <label className="result-selector">
              <span className="sr-only">Result set</span>
              <select
                value={selectedSet}
                onChange={(event) => {
                  setSearch(undefined);
                  show({ selectedSet: Number(event.target.value) });
                }}
              >
                {results.map((entry, index) => (
                  <option key={index} value={index}>
                    {index + 1}. {entry.command || "Statement"}{" "}
                    {entry.columns.length ? `(${entry.rowCount} rows)` : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          {result && result.columns.length > 0 ? (
            <>
              <DataGrid key={selectedSet} result={result} filtered={!!filter} />
              <div className="result-footer">
                <span>
                  <CircleCheck />
                  {filter
                    ? `${result.rows.length} matches · ${original.rowCount.toLocaleString()} rows returned`
                    : result.truncated
                      ? `Showing ${result.rows.length.toLocaleString()} of ${result.rowCount.toLocaleString()} rows`
                      : `${result.rowCount.toLocaleString()} ${result.rowCount === 1 ? "row" : "rows"} returned`}
                </span>
                <span>
                  {result.columns.length}{" "}
                  {result.columns.length === 1 ? "column" : "columns"}
                </span>
              </div>
            </>
          ) : (
            <div className="panel-empty">
              <Table2 />
              <strong>
                {mode === "opening"
                  ? "Opening workspace"
                  : busy
                    ? slow
                      ? "Query still running"
                      : "Running query"
                    : result
                      ? "Statement completed"
                      : "No results yet"}
              </strong>
              <span>
                {mode === "opening"
                  ? "Starting PostgreSQL on this device…"
                  : busy
                    ? "PostgreSQL is processing this request."
                    : "Run SQL to see the returned rows here."}
              </span>
            </div>
          )}
        </>
      )}
      {panel === "messages" && (
        <div className="messages scroll-content" aria-live="polite">
          {(error || storageNote) && (
            <div className="message error">
              <AlertCircle />
              <div className="message-body">
                <div className="message-head">
                  <strong>
                    {error?.code
                      ? `SQLSTATE ${error.code}`
                      : "Workbench message"}
                  </strong>
                  {location ? (
                    <span className="location-pill">
                      Line {location.line}, column {location.column}
                      {error?.position ? ` (position ${error.position})` : ""}
                    </span>
                  ) : (
                    error?.position && (
                      <span className="location-pill">
                        Position {error.position}
                      </span>
                    )
                  )}
                </div>
                <p>{error?.message || storageNote}</p>
                {error?.detail && (
                  <p className="message-detail">Detail: {error.detail}</p>
                )}
                {error?.hint && (
                  <p className="message-detail">Hint: {error.hint}</p>
                )}
                {advice && (
                  <p className="error-advice">
                    <Lightbulb size={14} />
                    <span>{advice}</span>
                  </p>
                )}
                {state === "aborted" && (
                  <div className="message-recovery">
                    <p>
                      This transaction failed. Roll back to discard its
                      uncommitted changes, or run ROLLBACK TO a savepoint.
                    </p>
                    <button
                      className="button small"
                      disabled={busy}
                      onClick={() => void runSql("ROLLBACK")}
                    >
                      <RotateCcw /> Roll back transaction
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
          {results.map((entry, i) => (
            <div className="message" key={i}>
              <Check />
              <div>
                <strong>{entry.command || "Statement completed"}</strong>
                <p>
                  {entry.affectedRows !== undefined
                    ? `${entry.affectedRows} rows affected`
                    : entry.columns.length
                      ? `${entry.rowCount} rows returned`
                      : "Completed successfully"}
                </p>
              </div>
            </div>
          ))}
          {execution?.notices.map((notice, index) => (
            <div className="message" key={index}>
              <Terminal />
              <div>
                <strong>{notice.code || "Notice"}</strong>
                <p>{notice.message}</p>
              </div>
            </div>
          ))}
          {!error && !storageNote && !results.length && (
            <p className="empty-inline">
              Query notices and SQL errors appear here.
            </p>
          )}
        </div>
      )}
      {panel === "history" && (
        <div className="history-list scroll-content">
          {!history.length && (
            <p className="empty-inline">Executed queries will appear here.</p>
          )}
          {history.length > 0 && !matches.length && (
            <p className="empty-inline">No queries match this filter.</p>
          )}
          {matches.map((entry) => (
            <button
              type="button"
              key={entry.id}
              onClick={() => addTab(entry.sql, "History query")}
            >
              {entry.error ? (
                <AlertCircle className="failure-icon" />
              ) : (
                <Check className="success-icon" />
              )}
              <code>{entry.sql}</code>
              <span>{entry.duration.toFixed(1)} ms</span>
              <time dateTime={new Date(entry.timestamp).toISOString()}>
                {new Date(entry.timestamp).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </time>
            </button>
          ))}
        </div>
      )}
    </section>
  );
});
