import { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Database,
  KeyRound,
  Table2,
} from "lucide-react";
import type { Challenge } from "../content/library";
import { datasets, seedFor } from "../datasets/manifests";
import { normalizeError } from "../engine/protocol";
import type { Catalog, Result } from "../engine/protocol";
import { WorkerClient } from "../engine/worker-client";
import { IconButton } from "../components/ui";

type Props = { task: Challenge; submitted?: Result; timed: boolean };
type Preview = { id: string; result?: Result; error?: string };
type Panel = "expected" | "submitted" | "schema";

// The keyed child owns a single disposable worker for this dataset version.
// Never run submitted SQL on the connection that supplies reference answers.
export function InterviewData(props: Props) {
  const [retry, setRetry] = useState(0);
  const { task } = props;
  return (
    <PreviewPane
      key={`${task.datasetId}-${task.datasetVersion}-${retry}`}
      {...props}
      retry={() => setRetry((n) => n + 1)}
    />
  );
}

function PreviewPane({
  task,
  submitted,
  timed,
  retry,
}: Props & { retry: () => void }) {
  const [catalog, setCatalog] = useState<Catalog>();
  const [preview, setPreview] = useState<Preview>();
  const [panel, setPanel] = useState<Panel>("expected");
  const client = useRef<WorkerClient | null>(null);
  const { id, datasetId, datasetVersion } = task;
  useEffect(() => {
    const worker = new WorkerClient();
    client.current = worker;
    let alive = true;
    void worker
      .send(
        { op: "open", fresh: true, seed: seedFor(datasetId, datasetVersion) },
        45000,
      )
      .then((data) => {
        if (alive) setCatalog(data.catalog);
      })
      .catch((error) => {
        if (alive) setPreview({ id: "", error: normalizeError(error).message });
      });
    return () => {
      alive = false;
      worker.terminate("Practice data closed.");
      client.current = null;
    };
  }, [datasetId, datasetVersion]);
  useEffect(() => {
    if (!catalog || timed || !client.current) return;
    let alive = true;
    const worker = client.current;
    // Skip intermediate rows while paging quickly through the question list.
    const timer = setTimeout(() => {
      void worker
        .send({ op: "practicePreview", challenge: id }, 15000)
        .then((result) => {
          if (alive) setPreview({ id, result });
        })
        .catch((error) => {
          if (alive) setPreview({ id, error: normalizeError(error).message });
        });
    }, 80);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [id, catalog, timed]);
  useEffect(() => {
    setPanel(timed ? "schema" : submitted ? "submitted" : "expected");
  }, [id, timed, submitted]);
  const active = timed
    ? "schema"
    : panel === "submitted" && !submitted
      ? "expected"
      : panel;
  const current =
    preview?.id === id || preview?.id === "" ? preview : undefined;
  const output = active === "submitted" ? submitted : current?.result;
  const error = !catalog || active === "expected" ? current?.error : undefined;
  const name = datasets.find((d) => d.id === datasetId)?.title;
  return (
    <aside className="interview-data" aria-label="Practice data">
      <div className="data-tabs" role="group" aria-label="Practice views">
        {!timed && (
          <button
            aria-pressed={active === "expected"}
            onClick={() => setPanel("expected")}
          >
            <Table2 />
            Expected output
          </button>
        )}
        {submitted && !timed && (
          <button
            aria-pressed={active === "submitted"}
            onClick={() => setPanel("submitted")}
          >
            Your output
          </button>
        )}
        <button
          aria-pressed={active === "schema"}
          onClick={() => setPanel("schema")}
        >
          <Database />
          Schema
        </button>
      </div>
      {error ? (
        <div role="alert" className="preview-message">
          {error}{" "}
          <button className="button" onClick={retry}>
            Retry
          </button>
        </div>
      ) : active === "schema" && catalog ? (
        <div className="practice-schema">
          <h3>
            {name} v{datasetVersion}{" "}
            <span>{catalog.relations.length} tables</span>
          </h3>
          {catalog.relations.map((r) => (
            <details key={r.name}>
              <summary>
                <Table2 />
                {r.name}
                <span>{r.columns.length} columns</span>
              </summary>
              {r.columns.map((c) => {
                const fk = catalog.foreignKeys.find(
                  (key) =>
                    key.source === r.name && key.sourceColumns.includes(c.name),
                );
                return (
                  <div key={c.name}>
                    <code>
                      {r.key.includes(c.name) && <KeyRound aria-label="Key" />}
                      {c.name}
                    </code>
                    <span>
                      {c.dataType}
                      {fk && (
                        <small>
                          → {fk.target}.
                          {fk.targetColumns[fk.sourceColumns.indexOf(c.name)]}
                        </small>
                      )}
                    </span>
                  </div>
                );
              })}
            </details>
          ))}
        </div>
      ) : output && active !== "schema" ? (
        <Output
          key={id + active}
          result={output}
          label={active === "expected" ? "Expected output" : "Your output"}
        />
      ) : (
        <p className="preview-message" role="status">
          {catalog
            ? "Running the reference query…"
            : "Loading " + name + " data…"}
        </p>
      )}
      <p className="data-note">
        <Database /> {name} v{datasetVersion} · Isolated practice data
      </p>
    </aside>
  );
}

const pageSize = 10;
function Output({ result, label }: { result: Result; label: string }) {
  const [page, setPage] = useState(0);
  const { rows, columns } = result;
  const start = page * pageSize;
  const end = Math.min(rows.length, start + pageSize);
  if (!columns.length)
    return (
      <p className="preview-message">
        {result.command}{" "}
        {result.affectedRows !== undefined
          ? `· ${result.affectedRows} affected`
          : ""}
      </p>
    );
  return (
    <>
      <div className="preview-count">
        <strong>
          {result.rowCount.toLocaleString()}{" "}
          {result.rowCount === 1 ? "row" : "rows"}
        </strong>
        <span>
          {columns.length} {columns.length === 1 ? "column" : "columns"}
        </span>
      </div>
      <div
        className="preview-grid"
        role="region"
        aria-label={label + " table"}
        tabIndex={0}
      >
        <table aria-label={label}>
          <thead>
            <tr>
              {columns.map((c, i) => (
                <th key={i} scope="col">
                  {c.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(start, end).map((row, i) => (
              <tr key={start + i}>
                {row.map((v, j) => (
                  <td key={j}>{v === null ? <em>NULL</em> : String(v)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {result.truncated && (
        <p className="preview-message">Showing the first {rows.length} rows.</p>
      )}
      {rows.length > pageSize && (
        <div className="preview-pages">
          <span aria-live="polite">
            {start + 1}–{end} of {rows.length.toLocaleString()}
          </span>
          <IconButton
            label="Previous output page"
            disabled={!page}
            onClick={() => setPage((n) => n - 1)}
          >
            <ChevronLeft />
          </IconButton>
          <IconButton
            label="Next output page"
            disabled={end >= rows.length}
            onClick={() => setPage((n) => n + 1)}
          >
            <ChevronRight />
          </IconButton>
        </div>
      )}
    </>
  );
}
