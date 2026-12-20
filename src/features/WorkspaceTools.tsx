import { useState } from "react";
import { Database, Download, RotateCcw, Trash2, Upload } from "lucide-react";
import {
  createWorkspace,
  deleteWorkspace,
  exportWorkspace,
  replaceWorkspace,
  runSql,
  useWorkbench,
} from "../app/workbench";
import { Modal } from "../components/ui";
import { datasetOptions, seedFor } from "../datasets/manifests";
import { examplesFor } from "../datasets/examples";
import type { DatasetId } from "../datasets/manifests";
import { FILE_LIMIT, normalizeError } from "../engine/protocol";
import { download, safeFilename } from "../lib/csv";

export function NewWorkspace({
  close,
  created,
  initialDataset = "empty",
}: {
  close: () => void;
  created: () => void;
  initialDataset?: DatasetId;
}) {
  const workspaces = useWorkbench((state) => state.workspaces);
  const [customName, setName] = useState<string>();
  const [dataset, setDataset] = useState<DatasetId>(initialDataset);
  const choice = datasetOptions.find((entry) => entry.id === dataset)!;
  const base = choice.title + " Lab";
  const titles = new Set(workspaces.map((item) => item.title.toLowerCase()));
  let suggested = base;
  for (let i = 2; titles.has(suggested.toLowerCase()); i++)
    suggested = base + " " + i;
  const name = customName ?? (dataset === "empty" ? "" : suggested);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Modal
      title="New workspace"
      close={() => {
        if (!busy) close();
      }}
    >
      <form
        className="tool-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (busy) return;
          setBusy(true);
          setError("");
          void createWorkspace(name, dataset)
            .then(created)
            .catch((error: unknown) => setError(normalizeError(error).message))
            .finally(() => setBusy(false));
        }}
      >
        <label>
          Workspace name
          <input
            autoFocus
            required
            disabled={busy}
            maxLength={64}
            placeholder="e.g. SQL practice"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label>
          Starting dataset
          <select
            disabled={busy}
            value={dataset}
            onChange={(event) => setDataset(event.target.value as DatasetId)}
          >
            {datasetOptions.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.title}
              </option>
            ))}
          </select>
        </label>
        <div className="dataset-summary">
          <p>{choice.description}.</p>
          {choice.id !== "empty" && (
            <>
              <strong>
                {Object.keys(choice.counts).length} tables ·{" "}
                {Object.values(choice.counts)
                  .reduce<number>((sum, n) => sum + n, 0)
                  .toLocaleString()}{" "}
                rows · Version {choice.version}
              </strong>
              <dl
                className="dataset-tables"
                aria-label="Starting rows by table"
              >
                {Object.entries(choice.counts).map(([table, rows]) => (
                  <div key={table}>
                    <dt>{table}</dt>
                    <dd>{rows.toLocaleString()}</dd>
                  </div>
                ))}
              </dl>
              <p>
                Starts with “{examplesFor(dataset, choice.version)[0].title}”.
              </p>
              <button
                className="text-button dataset-download"
                type="button"
                disabled={busy}
                onClick={() => {
                  download(
                    new Blob([seedFor(choice.id, choice.version)], {
                      type: "application/sql;charset=utf-8",
                    }),
                    choice.id + "-v" + choice.version + ".sql",
                  );
                }}
              >
                <Download size={14} /> Download starter SQL
              </button>
            </>
          )}
        </div>
        {error && (
          <p className="error-inline" role="alert">
            {error}
          </p>
        )}
        <div className="form-actions">
          <button
            type="button"
            className="button"
            disabled={busy}
            onClick={close}
          >
            Cancel
          </button>
          <button className="button primary" disabled={busy || !name.trim()}>
            <Database />
            {busy ? "Creating…" : "Create workspace"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

type Operation = "reset" | "delete" | "restore" | "import";

export function WorkspaceTools({ close }: { close: () => void }) {
  const { workspace, mode, state } = useWorkbench();
  const [pending, setPending] = useState<Operation>();
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const ready = mode === "ready";
  const idle = state === "none";
  const labels = {
    reset: "Reset workspace",
    delete: "Delete workspace",
    restore: "Restore snapshot",
    import: "Run SQL file",
  };
  function choose(next: Operation) {
    setPending(next);
    setFile(undefined);
    setError("");
    setMessage("");
  }
  async function act(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await action();
    } catch (error) {
      setError(normalizeError(error).message);
    } finally {
      setBusy(false);
    }
  }
  async function apply() {
    if (pending === "delete") {
      await deleteWorkspace();
      close();
    }
    if (pending === "reset" || pending === "restore") {
      if (pending === "restore" && !file) return;
      await replaceWorkspace(pending === "restore" ? file : undefined);
      setMessage(
        pending === "restore" ? "Snapshot restored." : "Workspace reset.",
      );
    }
    if (pending === "import" && file) {
      if (file.size > FILE_LIMIT)
        throw new Error("Select a SQL file no larger than 10 MiB.");
      const sql = await file.text();
      if (!sql.trim()) throw new Error("This SQL file is empty.");
      await runSql(sql, true);
      close();
    }
    setPending(undefined);
    setFile(undefined);
  }
  return (
    <Modal
      title="Workspace settings"
      close={() => {
        if (!busy) close();
      }}
    >
      <div className="tool-form">
        <div className="settings-overview">
          <div>
            <h3>{workspace?.title ?? "Local storage"}</h3>
            <p className="muted">
              Stored locally in IndexedDB. Download a snapshot to keep an
              offline backup or move workspaces between browsers.
            </p>
          </div>
          {workspace && (
            <span className="settings-badge">
              {datasetOptions.find((d) => d.id === workspace.dataset)?.title ??
                workspace.dataset}
              {workspace.dataset !== "empty" && " v" + workspace.version}
            </span>
          )}
        </div>
        <div className="settings-group">
          <h4>Backup &amp; SQL import</h4>
          <div className="tool-actions">
            <button
              className="button"
              disabled={busy || !ready || !idle}
              onClick={() =>
                void act(async () => {
                  const snapshot = await exportWorkspace();
                  download(
                    snapshot,
                    safeFilename(workspace?.title ?? "") + ".sql-lab",
                  );
                  setMessage("Snapshot downloaded.");
                })
              }
            >
              <Download /> Download snapshot
            </button>
            <button
              className="button"
              disabled={busy || !workspace || (ready && !idle)}
              onClick={() => choose("restore")}
            >
              <Upload /> Restore snapshot
            </button>
            <button
              className="button"
              disabled={busy || !ready}
              onClick={() => choose("import")}
            >
              <Upload /> Import SQL script
            </button>
          </div>
        </div>
        <div className="settings-group danger-zone">
          <h4>Danger zone</h4>
          <div className="tool-actions">
            <button
              className="button"
              disabled={busy || !workspace || (ready && !idle)}
              onClick={() => choose("reset")}
            >
              <RotateCcw /> Reset workspace
            </button>
            <button
              className="button danger"
              disabled={busy || !ready || !idle}
              onClick={() => choose("delete")}
            >
              <Trash2 /> Delete workspace
            </button>
          </div>
        </div>
        {pending && (
          <form
            className="tool-form confirmation"
            onSubmit={(event) => {
              event.preventDefault();
              void act(apply);
            }}
          >
            <h3>{labels[pending]}</h3>
            <p>
              {pending === "restore"
                ? "Restoring replaces this workspace's current database with the backup."
                : pending === "delete"
                  ? "This permanently removes the workspace database, query drafts, and history."
                  : pending === "import"
                    ? "This runs the PostgreSQL script against the current workspace. Its commands can change or delete data."
                    : "Reset replaces this database with a fresh copy of its starting dataset."}
            </p>
            {(pending === "import" || pending === "restore") && (
              <label>
                {pending === "restore" ? "Snapshot file" : "PostgreSQL script"}
                <input
                  type="file"
                  accept={
                    pending === "restore" ? ".sql-lab" : ".sql,text/plain"
                  }
                  onChange={(event) => setFile(event.target.files?.[0])}
                  required
                />
              </label>
            )}
            <div className="form-actions">
              <button
                className="button"
                type="button"
                disabled={busy}
                onClick={() => setPending(undefined)}
              >
                Cancel
              </button>
              <button
                className={
                  pending === "import" ? "button primary" : "button danger"
                }
                disabled={busy}
              >
                {busy ? "Working…" : labels[pending]}
              </button>
            </div>
          </form>
        )}
        {message && (
          <p className="success-inline" role="status">
            {message}
          </p>
        )}
        {error && (
          <p className="error-inline" role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
