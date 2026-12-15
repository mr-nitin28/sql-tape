import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import type { KeyboardEvent, PointerEvent } from "react";
import {
  BookOpen,
  ChartNoAxesColumn,
  ChevronDown,
  CircleHelp,
  Code2,
  Database,
  FileUp,
  FileDown,
  Library,
  BookOpenText,
  ArrowLeftRight,
  Maximize2,
  Minimize2,
  FlaskConical,
  GraduationCap,
  HardDrive,
  Moon,
  PanelLeft,
  Play,
  Plus,
  RotateCcw,
  Settings,
  Square,
  Sun,
  Terminal,
  WandSparkles,
  X,
} from "lucide-react";
import brandMark from "./brand.svg";
import { IconButton, Modal } from "../components/ui";
import type { EditorCommands } from "../components/SqlEditor";
import { Explorer } from "../features/Explorer";
import { Results } from "../features/Results";
import { NewWorkspace, WorkspaceTools } from "../features/WorkspaceTools";
import type { LearningMode } from "../features/Learning";
import type { Relation } from "../engine/protocol";
import { normalizeError, SQL_LIMIT } from "../engine/protocol";
import { relationId } from "../engine/catalog";
import { ident, qualified } from "../lib/sql";
import { download, safeFilename } from "../lib/csv";
import { examplesFor } from "../datasets/examples";
import { datasetOptions, datasets } from "../datasets/manifests";
import type { DatasetId } from "../datasets/manifests";
import {
  addTab,
  closeTab,
  createWorkspace,
  databaseAction,
  initializeWorkbench,
  openWorkspace,
  runPlan,
  runSql,
  selectTab,
  setTheme,
  show,
  stopQuery,
  updateTab,
  useWorkbench,
} from "./workbench";

const SqlEditor = lazy(() => import("../components/SqlEditor"));
const Designer = lazy(() => import("../features/Designer"));
const Records = lazy(() => import("../features/Records"));
const Relationships = lazy(() => import("../features/Relationships"));
const Learning = lazy(() => import("../features/Learning"));

const modes = [
  { id: "workbench", label: "Workbench", icon: Terminal },
  { id: "learn", label: "Learn", icon: BookOpen },
  { id: "interviews", label: "Interviews", icon: GraduationCap },
  { id: "qa", label: "QA Lab", icon: FlaskConical },
] as const;
const appleKeyboard = /Macintosh|iPad|iPhone/.test(navigator.userAgent);

type Dialog =
  | { kind: "new"; dataset?: DatasetId }
  | {
      kind: "settings" | "help" | "relationships" | "stop" | "examples";
    }
  | { kind: "records" | "designer"; relation?: string };

function ResizeHandle({
  vertical,
  adjust,
  value,
}: {
  vertical?: boolean;
  adjust: (delta: number) => void;
  value: number;
}) {
  const location = useRef(0);
  const coordinate = (event: PointerEvent) =>
    vertical ? event.clientY : event.clientX;
  function change(event: KeyboardEvent) {
    const backwards = vertical ? "ArrowUp" : "ArrowLeft";
    const forwards = vertical ? "ArrowDown" : "ArrowRight";
    if (event.key === backwards || event.key === forwards) {
      event.preventDefault();
      adjust(event.key === backwards ? -16 : 16);
    }
  }
  return (
    <div
      role="separator"
      aria-label={vertical ? "Resize query editor" : "Resize schema explorer"}
      aria-orientation={vertical ? "horizontal" : "vertical"}
      aria-valuenow={value}
      aria-valuemin={vertical ? 175 : 218}
      aria-valuemax={vertical ? 590 : 360}
      aria-valuetext={value + " pixels"}
      tabIndex={0}
      className={`resize-handle ${vertical ? "horizontal" : "vertical"}`}
      onKeyDown={change}
      onPointerDown={(event) => {
        location.current = coordinate(event);
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const next = coordinate(event);
        adjust(next - location.current);
        location.current = next;
      }}
    />
  );
}

export default function App() {
  const [page, setPage] = useState<"workbench" | LearningMode>("workbench");
  const [dialog, setDialog] = useState<Dialog>();
  const [selectedRelation, setSelectedRelation] = useState<string>();
  const [explorer, setExplorer] = useState(true);
  const [mobileExplorer, setMobileExplorer] = useState(false);
  const [compact, setCompact] = useState(
    () => window.matchMedia("(max-width: 760px)").matches,
  );
  useEffect(() => {
    const query = window.matchMedia("(max-width: 760px)");
    const changed = () => {
      setCompact(query.matches);
      setMobileExplorer(false);
    };
    query.addEventListener("change", changed);
    return () => query.removeEventListener("change", changed);
  }, []);
  useEffect(() => {
    if (!mobileExplorer) return;
    document.querySelector<HTMLButtonElement>(".drawer-close")?.focus();
    return () =>
      document
        .querySelector<HTMLButtonElement>('[aria-controls="schema-drawer"]')
        ?.focus();
  }, [mobileExplorer]);
  const [rail, setRail] = useState(280);
  const [editorHeight, setEditorHeight] = useState(385);
  const [expanded, setExpanded] = useState<"editor" | "output">();
  const toggleOutput = useCallback(
    () =>
      setExpanded((current) => (current === "output" ? undefined : "output")),
    [],
  );
  const BrandHeading = page === "workbench" ? "h1" : "div";
  const [hint, setHint] = useState("");
  const editor = useRef<EditorCommands | null>(null);
  const sqlFile = useRef<HTMLInputElement>(null);
  const tabStrip = useRef<HTMLDivElement>(null);
  const {
    workspaces,
    workspace,
    catalog,
    draft,
    version,
    theme,
    mode,
    busy,
    slow,
    state,
    execution,
    error,
    storageNote,
    lastRun,
  } = useWorkbench();
  const active = draft.tabs.find((tab) => tab.id === draft.current);
  const relation =
    catalog.relations.find((item) => relationId(item) === selectedRelation) ??
    catalog.relations.find(
      (item) =>
        item.schema === "public" &&
        item.name ===
          (workspace?.dataset === "subscriptions" ? "invoices" : "employees"),
    );
  const dialogRelation =
    dialog && "relation" in dialog
      ? catalog.relations.find((item) => relationId(item) === dialog.relation)
      : undefined;
  const label =
    mode === "opening"
      ? "Opening"
      : mode === "failed"
        ? "Disconnected"
        : busy
          ? "Running"
          : "Ready";
  const ready = mode === "ready";
  const source = datasetOptions.find((item) => item.id === workspace?.dataset);

  useEffect(() => {
    void initializeWorkbench().then(() => {
      if (import.meta.env.PROD && "serviceWorker" in navigator) {
        void navigator.serviceWorker
          .register(new URL("./sw.js", window.location.href))
          .catch(() => undefined);
      }
    });
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  // A new execution should bring its output back into view. Opening SQL
  // from history or a lesson also needs to reveal the editor.
  useEffect(() => {
    setExpanded(undefined);
  }, [workspace?.id, page, lastRun, error]);
  useEffect(() => setMobileExplorer(false), [page, workspace?.id]);
  useEffect(() => {
    setExpanded((current) => (current === "output" ? undefined : current));
  }, [draft.current]);
  useEffect(() => {
    tabStrip.current
      ?.querySelector(".active")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [draft.current, page]);
  useEffect(() => {
    function dismiss(event: Event) {
      if (event instanceof KeyboardEvent && event.key !== "Escape") return;
      if (
        event instanceof KeyboardEvent &&
        !event.defaultPrevented &&
        !document.querySelector(
          "dialog[open],details.dropdown[open],.suggest-widget.visible,.find-widget.visible",
        )
      ) {
        if (mobileExplorer) setMobileExplorer(false);
        else setExpanded(undefined);
      }
      document
        .querySelectorAll<HTMLDetailsElement>("details.dropdown[open]")
        .forEach((menu) => {
          if (event instanceof KeyboardEvent) {
            menu.querySelector("summary")?.focus();
          } else if (
            event.target instanceof Node &&
            menu.contains(event.target)
          )
            return;
          menu.open = false;
        });
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", dismiss);
    };
  }, [mobileExplorer]);

  function report(error: unknown) {
    show({ error: normalizeError(error), panel: "messages" });
  }

  function execute(selectionOnly = false, all = false) {
    const selection = editor.current?.selected();
    const sql = all
      ? active?.text
      : selection || (selectionOnly ? "" : active?.text);
    if (!sql?.trim()) {
      setHint(
        selectionOnly
          ? "Select SQL in the editor first."
          : "Enter SQL in the editor first.",
      );
      editor.current?.focus();
      return;
    }
    setHint("");
    void runSql(sql, false, !all && !!selection).catch(report);
  }

  async function formatSql() {
    if (!active?.text.trim() || !editor.current) return;
    const id = active.id;
    try {
      const { format } = await import("sql-formatter");
      const latest = useWorkbench.getState().draft;
      const entry = latest.tabs.find((tab) => tab.id === id);
      if (latest.current === id && entry)
        editor.current?.replace(
          format(entry.text, { language: "postgresql", tabWidth: 4 }),
        );
    } catch (error) {
      report(error);
    }
  }

  async function openPractice(
    sql: string,
    title: string,
    dataset: DatasetId = "company",
  ) {
    if (busy)
      throw new Error("Wait for the current database operation to finish.");
    const candidate = workspaces.find((entry) => entry.dataset === dataset);
    if (workspace?.dataset !== dataset || !ready) {
      if (candidate) await openWorkspace(candidate.id);
      else
        await createWorkspace(
          (datasetOptions.find((entry) => entry.id === dataset)?.title ??
            "SQL") + " Practice",
          dataset,
        );
    }
    const current = useWorkbench.getState();
    if (current.mode !== "ready" || current.workspace?.dataset !== dataset)
      throw new Error(
        current.error?.message ??
          current.storageNote ??
          "Could not open the practice workspace.",
      );
    addTab(sql, title + ".sql");
    setPage("workbench");
  }

  const inspect = useCallback((item: Relation) => {
    const id = relationId(item);
    setSelectedRelation(id);
    setDialog({ kind: "records", relation: id });
  }, []);
  const preview = useCallback((item: Relation) => {
    const order = item.key.length
      ? "\nORDER BY " + item.key.map(ident).join(", ")
      : "";
    addTab(
      `SELECT *\nFROM ${qualified(item.schema, item.name)}${order}\nLIMIT 100;`,
      item.name + ".sql",
    );
    setSelectedRelation(relationId(item));
    setMobileExplorer(false);
    setHint("");
  }, []);
  const closeDrawer = useCallback(() => setMobileExplorer(false), []);
  const create = useCallback(() => setDialog({ kind: "designer" }), []);
  const diagram = useCallback(() => setDialog({ kind: "relationships" }), []);

  async function openSqlFile(file: File) {
    if (file.size > SQL_LIMIT)
      throw new Error("Select a SQL file no larger than 1 MiB.");
    const text = await file.text();
    if (!text.trim()) throw new Error("This SQL file is empty.");
    if (useWorkbench.getState().workspace?.id !== workspace?.id) return;
    setHint("");
    addTab(text, file.name);
  }

  const refresh = useCallback(() => {
    void databaseAction({ op: "catalog" })
      .then((catalog) => show({ catalog, storageNote: undefined }))
      .catch(report);
  }, []);

  function toggleExplorer() {
    if (compact) setMobileExplorer(!mobileExplorer);
    else setExplorer(!explorer);
  }

  function closeDialog() {
    setDialog(undefined);
  }

  return (
    <div className={page === "workbench" ? "app desktop-workbench" : "app"}>
      <a className="skip-link" href="#main">
        Skip to main content
      </a>
      <header className="app-header">
        <BrandHeading
          aria-label={page === "workbench" ? "SQL Workbench" : undefined}
          className="brand-title"
        >
          <button
            className="brand"
            type="button"
            onClick={() => setPage("workbench")}
            aria-label="SQL Workbench Lab home"
          >
            <img className="brand-mark" alt="" src={brandMark} />
            <span className="brand-text">SQL Workbench</span>{" "}
            <span className="brand-lab">Lab</span>
          </button>
        </BrandHeading>
        <nav className="app-nav" aria-label="Main navigation">
          {modes.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setPage(id)}
              aria-current={page === id ? "page" : undefined}
            >
              <Icon />
              {label}
            </button>
          ))}
        </nav>
        <div className="header-actions">
          <div className="workspace-actions">
            <label className="workspace-picker">
              <Database />
              <span className="sr-only">Active workspace</span>
              <select
                title="Switch workspace or start from a dataset"
                value={workspace?.id ?? ""}
                disabled={busy}
                onChange={(event) => {
                  const value = event.target.value;
                  const dataset = datasets.find(
                    (entry) => value === "dataset:" + entry.id,
                  );
                  if (dataset) {
                    setDialog({ kind: "new", dataset: dataset.id });
                    return;
                  }
                  setHint("");
                  setSelectedRelation(undefined);
                  void openWorkspace(value).catch(report);
                }}
              >
                {!workspace && <option value="">Select workspace</option>}
                <optgroup label="Saved workspaces">
                  {workspaces.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Create from dataset">
                  {datasets.map((entry) => (
                    <option key={entry.id} value={"dataset:" + entry.id}>
                      {entry.title}
                    </option>
                  ))}
                </optgroup>
              </select>
              <ChevronDown className="picker-chevron" />
            </label>
            <button
              className="workspace-new"
              aria-label="New workspace"
              title="New workspace"
              disabled={busy}
              onClick={() => setDialog({ kind: "new" })}
            >
              <Plus />
              <span>New workspace</span>
            </button>
          </div>
          <IconButton
            label={
              theme === "light"
                ? "Switch to dark theme"
                : "Switch to light theme"
            }
            onClick={() => setTheme(theme === "light" ? "dark" : "light")}
          >
            {theme === "light" ? <Moon /> : <Sun />}
          </IconButton>
          <IconButton
            label="Workspace settings"
            disabled={busy}
            onClick={() => setDialog({ kind: "settings" })}
          >
            <Settings />
          </IconButton>
        </div>
      </header>

      {page === "workbench" ? (
        <main className="workbench" id="main">
          <div
            className="workspace-shell"
            data-explorer={explorer}
            data-mobile-explorer={mobileExplorer}
            style={
              {
                "--rail": `${rail}px`,
                "--editor": `${editorHeight}px`,
              } as React.CSSProperties
            }
          >
            <Explorer
              key={workspace?.id}
              catalog={catalog}
              selected={relation}
              closeDrawer={closeDrawer}
              ready={ready && !busy && state !== "aborted"}
              refresh={refresh}
              create={create}
              openRelation={inspect}
              preview={preview}
              diagram={diagram}
            />
            {explorer && (
              <ResizeHandle
                value={rail}
                adjust={(delta) =>
                  setRail((width) =>
                    Math.min(360, Math.max(218, width + delta)),
                  )
                }
              />
            )}
            {mobileExplorer && (
              <button
                className="drawer-shade"
                aria-label="Dismiss schema explorer"
                onClick={closeDrawer}
              />
            )}
            <div
              className="workspace-main"
              inert={mobileExplorer}
              data-expanded={expanded}
            >
              <section className="editor-panel" aria-label="Query editor">
                <div className="editor-tabs">
                  <IconButton
                    label="Toggle schema explorer"
                    aria-controls="schema-drawer"
                    aria-expanded={compact ? mobileExplorer : explorer}
                    onClick={toggleExplorer}
                  >
                    <PanelLeft />
                  </IconButton>
                  <div
                    className="tabs-strip"
                    aria-label="Open SQL files"
                    ref={tabStrip}
                  >
                    {draft.tabs.map((tab) => (
                      <div
                        key={tab.id}
                        className={`editor-tab ${tab.id === draft.current ? "active" : ""}`}
                      >
                        <button
                          type="button"
                          aria-pressed={tab.id === draft.current}
                          disabled={!ready}
                          title={tab.title}
                          onClick={() => {
                            selectTab(tab.id);
                            setHint("");
                          }}
                        >
                          <Code2 />
                          <span>{tab.title}</span>
                        </button>
                        <IconButton
                          label={`Close ${tab.title}`}
                          disabled={!ready}
                          onClick={() => closeTab(tab.id)}
                        >
                          <X />
                        </IconButton>
                      </div>
                    ))}
                  </div>
                  <IconButton
                    label="New query tab"
                    disabled={!ready}
                    onClick={() => {
                      addTab();
                      setHint("");
                      editor.current?.focus();
                    }}
                  >
                    <Plus />
                  </IconButton>
                  <div className="tab-tools">
                    <button
                      className="button toolbar-button"
                      aria-label="Quick guide"
                      title="Quick guide"
                      onClick={() => setDialog({ kind: "help" })}
                    >
                      <BookOpenText />
                      <span>Quick guide</span>
                    </button>
                    <button
                      className="button toolbar-button"
                      aria-label="Examples"
                      title="Query examples"
                      disabled={!ready}
                      onClick={() => setDialog({ kind: "examples" })}
                    >
                      <Library />
                      <span>Examples</span>
                    </button>
                  </div>
                </div>
                <div className="query-toolbar">
                  <div className="query-toolbar-actions">
                    <div className="run-split">
                      <button
                        type="button"
                        className="button primary"
                        onClick={() => execute()}
                        disabled={!ready || busy}
                        aria-label="Run query"
                        aria-keyshortcuts={
                          appleKeyboard ? "Meta+Enter" : "Control+Enter"
                        }
                      >
                        <Play size={14} fill="currentColor" />{" "}
                        <span>
                          Run<span className="run-word"> query</span>
                        </span>
                        <kbd
                          aria-hidden="true"
                          data-shortcut={appleKeyboard ? "⌘ ↵" : "Ctrl ↵"}
                        />
                      </button>
                      <details className="dropdown">
                        <summary aria-label="Run options" title="Run options">
                          <ChevronDown size={14} />
                        </summary>
                        <div className="dropdown-content">
                          <button
                            disabled={!ready || busy}
                            onClick={(event) => {
                              event.currentTarget.closest("details")!.open =
                                false;
                              execute(true);
                            }}
                          >
                            Run selection
                          </button>
                          <button
                            disabled={!ready || busy}
                            onClick={(event) => {
                              event.currentTarget.closest("details")!.open =
                                false;
                              execute(false, true);
                            }}
                          >
                            Run all SQL
                          </button>
                          <button
                            disabled={!ready || busy || !active?.text.trim()}
                            onClick={(event) => {
                              event.currentTarget.closest("details")!.open =
                                false;
                              void runPlan(
                                editor.current?.selected() || active!.text,
                              );
                            }}
                          >
                            Explain query
                          </button>
                        </div>
                      </details>
                    </div>
                    <button
                      className="button toolbar-button"
                      type="button"
                      aria-label="Format"
                      title="Format SQL"
                      onClick={() => void formatSql()}
                      disabled={!ready || !active?.text.trim() || busy}
                    >
                      <WandSparkles />
                      <span>Format</span>
                    </button>
                    <button
                      type="button"
                      className="button toolbar-button explain"
                      title="Show the PostgreSQL query plan"
                      disabled={!ready || busy || !active?.text.trim()}
                      onClick={() =>
                        void runPlan(editor.current?.selected() || active!.text)
                      }
                    >
                      <ChartNoAxesColumn /> Explain
                    </button>
                    <details className="dropdown transaction-menu">
                      <summary
                        className="button toolbar-button"
                        data-state={state}
                        title="Transaction controls"
                      >
                        <ArrowLeftRight />
                        <span>
                          {state === "aborted"
                            ? "Rollback required"
                            : state === "active"
                              ? "In transaction"
                              : "Transaction"}
                        </span>
                        <ChevronDown size={13} />
                      </summary>
                      <div className="dropdown-content">
                        <small>Shared by all query tabs</small>
                        {["BEGIN", "COMMIT", "ROLLBACK"].map((command) => (
                          <button
                            key={command}
                            disabled={
                              !ready ||
                              busy ||
                              (command === "BEGIN"
                                ? state !== "none"
                                : state === "none" ||
                                  (command === "COMMIT" && state === "aborted"))
                            }
                            onClick={(event) => {
                              event.currentTarget.closest("details")!.open =
                                false;
                              void runSql(command).catch(report);
                            }}
                          >
                            {command === "BEGIN"
                              ? "Begin transaction"
                              : command === "COMMIT"
                                ? "Commit"
                                : "Roll back"}
                          </button>
                        ))}
                      </div>
                    </details>
                    {slow && busy && (
                      <button
                        className="button toolbar-button danger"
                        onClick={() => setDialog({ kind: "stop" })}
                      >
                        <Square /> Stop
                      </button>
                    )}
                    {mode === "failed" && workspace && (
                      <button
                        className="button toolbar-button"
                        onClick={() =>
                          void openWorkspace(workspace.id).catch(report)
                        }
                      >
                        <RotateCcw /> Reopen
                      </button>
                    )}
                  </div>
                  <div className="file-tools">
                    <IconButton
                      label="Open SQL file"
                      disabled={!ready || busy}
                      onClick={() => sqlFile.current?.click()}
                    >
                      <FileUp />
                    </IconButton>
                    <IconButton
                      label="Download SQL file"
                      disabled={!active?.text.trim()}
                      onClick={() => {
                        if (active)
                          download(
                            new Blob([active.text], {
                              type: "text/plain;charset=utf-8",
                            }),
                            safeFilename(active.title.replace(/\.sql$/i, "")) +
                              ".sql",
                          );
                      }}
                    >
                      <FileDown />
                    </IconButton>
                    <span className="tool-divider" />
                    <IconButton
                      label={
                        expanded === "editor"
                          ? "Restore split view"
                          : "Expand editor"
                      }
                      onClick={() =>
                        setExpanded(
                          expanded === "editor" ? undefined : "editor",
                        )
                      }
                    >
                      {expanded === "editor" ? <Minimize2 /> : <Maximize2 />}
                    </IconButton>
                    <input
                      ref={sqlFile}
                      type="file"
                      hidden
                      accept=".sql,text/plain"
                      aria-label="SQL file for editor"
                      onChange={(event) => {
                        const file = event.currentTarget.files?.[0];
                        event.currentTarget.value = "";
                        if (file) void openSqlFile(file).catch(report);
                      }}
                    />
                  </div>
                </div>
                {hint && (
                  <div className="editor-hint" role="status">
                    {hint}
                    <IconButton
                      label="Dismiss editor message"
                      onClick={() => setHint("")}
                    >
                      <X />
                    </IconButton>
                  </div>
                )}
                <Suspense
                  fallback={
                    <div className="editor-placeholder">
                      Loading SQL editor…
                    </div>
                  }
                >
                  <SqlEditor
                    tabs={draft.tabs}
                    active={draft.current}
                    catalog={catalog}
                    theme={theme}
                    commands={editor}
                    workspaceId={workspace?.id}
                    readOnly={!ready}
                    onChange={updateTab}
                    onRun={() => execute()}
                  />
                </Suspense>
              </section>
              <ResizeHandle
                vertical
                value={editorHeight}
                adjust={(delta) =>
                  setEditorHeight((height) =>
                    Math.min(590, Math.max(175, height + delta)),
                  )
                }
              />
              <Results
                key={workspace?.id}
                expanded={expanded === "output"}
                toggleOutput={toggleOutput}
              />
            </div>
          </div>
        </main>
      ) : (
        <Suspense
          fallback={
            <main id="main" className="learning-page">
              Loading practice library…
            </main>
          }
        >
          <Learning key={page} mode={page} openInWorkbench={openPractice} />
        </Suspense>
      )}

      <footer className="status-bar">
        <span className="status-state" role="status" data-busy={busy}>
          <i data-mode={label} />
          {label}
        </span>
        <span className="status-engine">
          <Database /> PostgreSQL {version.split(" ")[0]}
        </span>
        <span className="status-transaction" data-state={state}>
          {state === "active"
            ? "Transaction open"
            : state === "aborted"
              ? "Transaction aborted · Rollback required"
              : state === "unknown"
                ? "Transaction status unavailable"
                : "Autocommit"}
        </span>
        <span className="status-timing">
          {execution
            ? `${execution.duration.toFixed(1)} ms${execution.results.some((entry) => entry.affectedRows !== undefined) ? ` · ${execution.results.reduce((total, entry) => total + (entry.affectedRows ?? 0), 0)} affected` : ""}`
            : error?.code
              ? `SQLSTATE ${error.code}`
              : ""}
        </span>
        <span
          className="local-status"
          data-issue={Boolean(storageNote)}
          title={storageNote ?? source?.description}
        >
          <HardDrive />
          {storageNote ? "Storage issue" : "Local storage"}
        </span>
        <IconButton
          label="Workbench help"
          onClick={() => setDialog({ kind: "help" })}
        >
          <CircleHelp />
        </IconButton>
      </footer>

      {dialog?.kind === "new" && (
        <NewWorkspace
          initialDataset={dialog.dataset}
          close={closeDialog}
          created={() => {
            setSelectedRelation(undefined);
            setHint("");
            setPage("workbench");
            closeDialog();
          }}
        />
      )}
      {dialog?.kind === "settings" && <WorkspaceTools close={closeDialog} />}
      {dialog?.kind === "examples" && workspace && (
        <Modal title="Query examples" close={closeDialog}>
          <div className="tool-form">
            <p>
              Open a {source?.id === "empty" ? "sample" : source?.title} query
              in a new tab, then choose <strong>Run query</strong>. Expected
              results use the original data.
            </p>
            <div className="example-list">
              {examplesFor(workspace.dataset, workspace.version).map(
                (entry) => (
                  <button
                    key={entry.title}
                    disabled={!ready}
                    onClick={() => {
                      addTab(entry.sql, entry.title);
                      setHint("");
                      closeDialog();
                    }}
                  >
                    <Code2 />
                    <span>
                      <strong>{entry.title}</strong>
                      <small>
                        {entry.rows} {entry.rows === 1 ? "row" : "rows"} ·{" "}
                        {entry.check}
                      </small>
                    </span>
                    <Plus />
                  </button>
                ),
              )}
            </div>
          </div>
        </Modal>
      )}
      {dialog?.kind === "help" && (
        <Modal title="Workbench help" close={closeDialog}>
          <div className="tool-form guide">
            <h3>Try your first query</h3>
            <ol>
              <li>
                Choose <strong>Examples</strong> to open SQL for your starting
                dataset. Your current tab stays open.
              </li>
              <li>
                Press <kbd>{appleKeyboard ? "Cmd" : "Ctrl"}+Enter</kbd> or
                choose <strong>Run query</strong>. Highlight text to run only
                the selection. With no selection, the entire tab runs.
              </li>
              <li>
                Compare <strong>Results</strong> with the example. For scripts,
                choose a result set. Open <strong>Messages</strong> for errors
                or <strong>History</strong> to reuse SQL.
              </li>
              <li>
                Use <strong>Explorer</strong> to find a column, inspect a table,
                or open a SELECT with the code icon. Try <strong>Learn</strong>{" "}
                for guided exercises.
              </li>
            </ol>
            <h3>Keep your work safe</h3>
            <p>
              All editor tabs share a PostgreSQL session. Commit or roll back
              before switching workspaces or using visual data tools. PostgreSQL
              runs on this device and saves committed data in the browser.
            </p>
            <p>
              Results display up to 1,000 rows. Download snapshots from
              workspace settings to preserve a separate backup.
            </p>
            <p>
              To move focus out of the editor, press{" "}
              {appleKeyboard ? "Ctrl+Shift+M" : "Ctrl+M"}, then Tab.
            </p>
            {page === "workbench" && (
              <div className="form-actions">
                <button
                  disabled={!ready}
                  className="button primary"
                  onClick={() => setDialog({ kind: "examples" })}
                >
                  Browse examples
                </button>
              </div>
            )}
          </div>
        </Modal>
      )}
      {dialog?.kind === "stop" && (
        <Modal title="Stop database worker?" close={closeDialog}>
          <div className="tool-form">
            <p>
              Stopping the worker may lose uncommitted and recent changes.
              Reopen the workspace to continue.
            </p>
            <div className="form-actions">
              <button className="button" onClick={closeDialog}>
                Keep running
              </button>
              <button
                className="button danger"
                onClick={() => {
                  stopQuery();
                  closeDialog();
                }}
              >
                Stop worker
              </button>
            </div>
          </div>
        </Modal>
      )}
      <Suspense
        fallback={
          dialog &&
          ["relationships", "designer", "records"].includes(dialog.kind) ? (
            <div role="status" className="loading-tool">
              Loading database tool…
            </div>
          ) : null
        }
      >
        {dialog?.kind === "relationships" && (
          <Relationships catalog={catalog} close={closeDialog} />
        )}
        {dialog?.kind === "designer" && (
          <Designer
            catalog={catalog}
            relation={dialogRelation}
            close={closeDialog}
            saved={(schema, name) => {
              setSelectedRelation(relationId({ schema, name }));
              closeDialog();
            }}
          />
        )}
        {dialog?.kind === "records" && dialogRelation && (
          <Records
            relation={dialogRelation}
            close={closeDialog}
            editSchema={() =>
              setDialog({ kind: "designer", relation: dialog.relation })
            }
          />
        )}
      </Suspense>
    </div>
  );
}
