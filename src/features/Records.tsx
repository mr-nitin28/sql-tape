import { useState } from "react";
import { Download, KeyRound, Pencil, Plus, Table2, Trash2 } from "lucide-react";
import { addTab, databaseAction, useWorkbench } from "../app/workbench";
import { Modal } from "../components/ui";
import { FILE_LIMIT, normalizeError } from "../engine/protocol";
import type { Relation, Result, Value } from "../engine/protocol";
import { csvStatements, download, parseCsv, safeFilename } from "../lib/csv";
import { ident, qualified } from "../lib/sql";
import { DataGrid } from "./Results";

type RecordField = {
  mode: "unchanged" | "default" | "value" | "null";
  value: string;
};

function literal(value: Value) {
  if (value === null) return "NULL";
  return (
    "E'" + String(value).replaceAll("\\", "\\\\").replaceAll("'", "''") + "'"
  );
}

export default function Records({
  relation,
  close,
  editSchema,
}: {
  relation: Relation;
  close: () => void;
  editSchema: () => void;
}) {
  const [view, setView] = useState<"structure" | "rows" | "import">(
    "structure",
  );
  const [result, setResult] = useState<Result>();
  const [form, setForm] = useState<RecordField[]>();
  const [original, setOriginal] = useState<Value[]>();
  const [csv, setCsv] = useState<ReturnType<typeof parseCsv>>();
  const [mapping, setMapping] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const state = useWorkbench((store) => store.state);
  const table = relation.kind === "Table";
  const writable = table && state === "none";
  const canEdit = writable && relation.key.length > 0;
  const name = qualified(relation.schema, relation.name);
  const columns = relation.columns;
  const rowQuery = `SELECT ${columns.length ? columns.map((column) => `${ident(column.name)}::text AS ${ident(column.name)}`).join(", ") : "*"} FROM ${name}${relation.key.length ? " ORDER BY " + relation.key.map((column) => `${name}.${ident(column)}`).join(", ") : ""} LIMIT 1001`;

  async function act(action: () => Promise<void>) {
    if (working) return;
    setWorking(true);
    setMessage("");
    setError("");
    try {
      await action();
    } catch (error) {
      setError(normalizeError(error).message);
    } finally {
      setWorking(false);
    }
  }

  async function loadRows() {
    setResult(
      await databaseAction({
        op: "query",
        statement: { sql: rowQuery, params: [] },
      }),
    );
    setView("rows");
  }

  function edit(row?: Value[]) {
    setOriginal(row);
    setForm(
      columns.map((column, index) => ({
        mode: row ? "unchanged" : "default",
        value: row ? String(row[index] ?? "") : "",
        ...(column.generated ? { mode: "unchanged" as const } : {}),
      })),
    );
    setDeleteConfirm(false);
  }

  async function save(remove = false) {
    if (!form || !writable || (original && !canEdit)) return;
    const params: Value[] = [];
    const bind = (value: Value) => `$${params.push(value)}`;
    const entries = columns.flatMap((column, i) => {
      const field = form[i];
      if (
        remove ||
        column.generated ||
        column.identity === "a" ||
        field.mode === "unchanged" ||
        (!original && field.mode === "default")
      )
        return [];
      return [
        [
          ident(column.name),
          field.mode === "default"
            ? "DEFAULT"
            : bind(field.mode === "null" ? null : field.value),
        ] as const,
      ];
    });
    let sql: string;
    if (original) {
      if (!entries.length && !remove)
        throw new Error("Change a field before saving.");
      const identity = relation.key.map(
        (key) =>
          `${ident(key)} = ${bind(original[columns.findIndex((column) => column.name === key)])}`,
      );
      const unchanged = columns.map(
        (column, index) =>
          `${ident(column.name)}::text IS NOT DISTINCT FROM ${bind(original[index])}`,
      );
      const where = [...identity, ...unchanged].join(" AND ");
      sql = remove
        ? `DELETE FROM ${name} WHERE ${where}`
        : `UPDATE ${name} SET ${entries.map(([column, value]) => `${column} = ${value}`).join(", ")} WHERE ${where}`;
    } else {
      sql = entries.length
        ? `INSERT INTO ${name} (${entries.map(([column]) => column).join(", ")}) VALUES (${entries.map(([, value]) => value).join(", ")})`
        : `INSERT INTO ${name} DEFAULT VALUES`;
    }
    await databaseAction({
      op: "mutate",
      statements: [{ sql, params }],
      singleRow: true,
    });
    setForm(undefined);
    await loadRows();
    setMessage(remove ? "Row deleted." : "Row saved.");
  }

  async function importFile(file: File) {
    if (file.size > FILE_LIMIT)
      throw new Error("Select a CSV file no larger than 10 MiB.");
    const parsed = parseCsv(await file.text());
    setCsv(parsed);
    setMapping(
      parsed.header.map((header) =>
        columns.some(
          (column) =>
            column.name === header &&
            !column.generated &&
            column.identity !== "a",
        )
          ? header
          : "",
      ),
    );
  }

  async function exportSql() {
    const data = await databaseAction({
      op: "query",
      statement: { sql: rowQuery, params: [] },
    });
    if (data.truncated)
      throw new Error(
        "Table SQL export supports up to 1,000 rows. Download a workspace snapshot for larger tables.",
      );
    const input = columns
      .map((column, index) => ({ ...column, index }))
      .filter((column) => !column.generated);
    const header = `-- Data only. Restore into an empty table with the matching schema.\nBEGIN;\n`;
    const override = input.some((column) => column.identity === "a")
      ? " OVERRIDING SYSTEM VALUE"
      : "";
    const inserts = data.rows.map((row) =>
      input.length
        ? `INSERT INTO ${name} (${input.map((column) => ident(column.name)).join(", ")})${override} VALUES (${input.map((column) => literal(row[column.index])).join(", ")});`
        : `INSERT INTO ${name} DEFAULT VALUES;`,
    );
    download(
      new Blob([header, inserts.join("\n"), "\nCOMMIT;\n"], {
        type: "text/plain",
      }),
      safeFilename(relation.name) + ".sql",
    );
  }

  return (
    <Modal
      title={`${relation.schema}.${relation.name}`}
      close={() => {
        if (!working) close();
      }}
      wide
    >
      <div className="tool-form">
        <div className="section-heading wrap">
          <div className="segmented">
            <button
              aria-pressed={view === "structure"}
              onClick={() => {
                setView("structure");
                setForm(undefined);
              }}
            >
              Structure
            </button>
            {relation.kind !== "Sequence" && (
              <button
                aria-pressed={view === "rows"}
                disabled={working || state === "aborted"}
                onClick={() => void act(loadRows)}
              >
                Rows
              </button>
            )}
            {table && (
              <button
                aria-pressed={view === "import"}
                disabled={!writable || working}
                onClick={() => {
                  setView("import");
                  setForm(undefined);
                }}
              >
                Import CSV
              </button>
            )}
          </div>
          <div className="inline-actions wrap">
            <button
              className="button small"
              onClick={() => {
                addTab(
                  `SELECT *\nFROM ${name}\nLIMIT 100;`,
                  relation.name + ".sql",
                );
                close();
              }}
            >
              <Table2 /> Open query
            </button>
            {table && (
              <>
                <button
                  className="button small"
                  disabled={working || state === "aborted"}
                  onClick={() => void act(exportSql)}
                >
                  <Download /> Data SQL
                </button>
                <button
                  className="button small"
                  disabled={!writable || working}
                  onClick={editSchema}
                >
                  <Pencil /> Edit table
                </button>
              </>
            )}
          </div>
        </div>
        {error && (
          <p className="error-inline" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="success-inline" role="status">
            {message}
          </p>
        )}
        {view === "structure" && (
          <>
            <div className="structure-scroll">
              <table className="structure">
                <thead>
                  <tr>
                    <th scope="col">Column</th>
                    <th scope="col">Type</th>
                    <th scope="col">Nullable</th>
                    <th scope="col">Default</th>
                  </tr>
                </thead>
                <tbody>
                  {columns.map((column) => (
                    <tr key={column.name}>
                      <td>
                        {relation.key.includes(column.name) && (
                          <KeyRound size={13} />
                        )}
                        {column.name}
                      </td>
                      <td>
                        <code>{column.dataType}</code>
                      </td>
                      <td>{column.nullable ? "Yes" : "No"}</td>
                      <td>
                        <code>
                          {column.defaultValue ||
                            (column.identity ? "Identity" : "—")}
                        </code>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {(["constraints", "indexes", "triggers"] as const).map(
              (kind) =>
                relation[kind].length > 0 && (
                  <details className="tool-details" key={kind}>
                    <summary>
                      {kind[0].toUpperCase() + kind.slice(1)} (
                      {relation[kind].length})
                    </summary>
                    {relation[kind].map((entry) => (
                      <pre className="code-block" key={entry.name}>
                        {entry.name}
                        {"\n"}
                        {entry.definition}
                      </pre>
                    ))}
                  </details>
                ),
            )}
          </>
        )}
        {view === "rows" && (
          <>
            <div className="section-heading">
              <span className="muted">
                {result?.truncated
                  ? "Showing the first 1,000 rows."
                  : `${result?.rowCount ?? 0} rows`}
                {!canEdit &&
                  " · Updates and deletes require an idle base table with a unique, non-null key."}
              </span>
              {writable && (
                <button
                  className="button small"
                  onClick={() => edit()}
                  disabled={working}
                >
                  <Plus /> Insert row
                </button>
              )}
            </div>
            {result && (
              <div className="record-grid">
                <DataGrid
                  result={result}
                  allowSelection={canEdit}
                  onRow={edit}
                  columnHints={columns}
                />
              </div>
            )}
            {form && (
              <form
                className="tool-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  void act(() => save());
                }}
              >
                <h3>{original ? "Edit row" : "Insert row"}</h3>
                <div className="field-grid">
                  {columns.map((column, index) => {
                    const field = form[index];
                    const readonly =
                      column.generated || column.identity === "a";
                    const update = (patch: Partial<RecordField>) =>
                      setForm(
                        form.map((entry, i) =>
                          i === index ? { ...entry, ...patch } : entry,
                        ),
                      );
                    return (
                      <div className="row-field" key={column.name}>
                        <label>
                          {column.name} <small>{column.dataType}</small>
                          <select
                            value={field.mode}
                            disabled={readonly}
                            onChange={(event) =>
                              update({
                                mode: event.target.value as RecordField["mode"],
                              })
                            }
                          >
                            {(original || readonly) && (
                              <option value="unchanged">Unchanged</option>
                            )}
                            <option value="default">Default</option>
                            <option value="value">Value</option>
                            {column.nullable && (
                              <option value="null">SQL NULL</option>
                            )}
                          </select>
                        </label>
                        <input
                          aria-label={`${column.name} value`}
                          value={field.value}
                          disabled={readonly || field.mode !== "value"}
                          onChange={(event) =>
                            update({ value: event.target.value })
                          }
                        />
                      </div>
                    );
                  })}
                </div>
                <div className="form-actions">
                  {original && (
                    <button
                      type="button"
                      className="button danger"
                      disabled={working}
                      onClick={() =>
                        deleteConfirm
                          ? void act(() => save(true))
                          : setDeleteConfirm(true)
                      }
                    >
                      <Trash2 />
                      {deleteConfirm ? "Confirm delete row" : "Delete row"}
                    </button>
                  )}
                  <button
                    type="button"
                    className="button"
                    onClick={() => setForm(undefined)}
                    disabled={working}
                  >
                    Cancel
                  </button>
                  <button className="button primary" disabled={working}>
                    Save row
                  </button>
                </div>
              </form>
            )}
          </>
        )}
        {view === "import" && (
          <form
            className="tool-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (!csv) return;
              void act(async () => {
                const count = await databaseAction({
                  op: "mutate",
                  statements: csvStatements(relation, csv, mapping),
                });
                setCsv(undefined);
                await loadRows();
                setMessage(`${count} rows imported.`);
              });
            }}
          >
            <label>
              CSV file
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  setCsv(undefined);
                  if (file) void act(() => importFile(file));
                }}
                disabled={working}
              />
            </label>
            <p className="muted">
              The first row supplies column names. Use <code>\N</code> for SQL
              NULL and <code>\\N</code> for a literal \N.
            </p>
            {csv && (
              <>
                <h3>Map columns and preview</h3>
                <div className="field-grid">
                  {csv.header.map((header, index) => (
                    <label key={header}>
                      {header}
                      <select
                        value={mapping[index]}
                        onChange={(event) =>
                          setMapping(
                            mapping.map((entry, i) =>
                              i === index ? event.target.value : entry,
                            ),
                          )
                        }
                      >
                        <option value="">Skip field</option>
                        {columns
                          .filter(
                            (column) =>
                              !column.generated && column.identity !== "a",
                          )
                          .map((column) => (
                            <option key={column.name}>{column.name}</option>
                          ))}
                      </select>
                    </label>
                  ))}
                </div>
                <div className="structure-scroll">
                  <table className="structure">
                    <thead>
                      <tr>
                        {csv.header.map((header) => (
                          <th key={header}>{header}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {csv.records.slice(0, 5).map((row, index) => (
                        <tr key={index}>
                          {row.map((cell, column) => (
                            <td key={column}>{cell}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="form-actions">
                  <button
                    className="button primary"
                    disabled={!writable || working}
                  >
                    Import {csv.records.length} rows
                  </button>
                </div>
              </>
            )}
          </form>
        )}
      </div>
    </Modal>
  );
}
