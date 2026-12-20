import { create } from "zustand";
import { examplesFor } from "../datasets/examples";
import { datasets } from "../datasets/manifests";
import type { DatasetId } from "../datasets/manifests";
import { emptyCatalog, normalizeError } from "../engine/protocol";
import type {
  Catalog,
  DatabaseError,
  DbState,
  Execution,
  Operation,
  ResponseData,
} from "../engine/protocol";
import { DatabaseFailure } from "../engine/worker-client";
import {
  cleanStorage,
  listWorkspaces,
  makeWorkspace,
  metadata,
  removeWorkspace,
} from "../storage/local";
import type { Draft, History, Tab, Workspace } from "../storage/local";
import { WorkspaceSession } from "../storage/session";
import { packSnapshot, unpackSnapshot } from "../storage/snapshot";

export type Panel = "results" | "messages" | "history";
type State = {
  workspaces: Workspace[];
  workspace?: Workspace;
  version: string;
  mode: "opening" | "ready" | "failed";
  busy: boolean;
  slow: boolean;
  state: DbState;
  catalog: Catalog;
  draft: Draft;
  execution?: Execution;
  lastRun?: {
    sql: string;
    tab?: Tab;
    kind: "query" | "selection" | "script" | "plan" | "command";
  };
  error?: DatabaseError;
  storageNote?: string;
  datasetNote?: string;
  panel: Panel;
  selectedSet: number;
  theme: "light" | "dark";
};

function tab(text = "", title = "Query 1"): Tab {
  return { id: crypto.randomUUID(), title, text };
}
function draftFor(text = ""): Draft {
  const first = tab(text);
  return { tabs: [first], current: first.id, history: [] };
}

export const useWorkbench = create<State>(() => ({
  workspaces: [],
  version: "",
  mode: "opening",
  busy: false,
  slow: false,
  state: "unknown",
  catalog: emptyCatalog,
  draft: draftFor(),
  panel: "results",
  selectedSet: 0,
  theme: "light",
}));
const get = useWorkbench.getState;
export const show = useWorkbench.setState;
let session: WorkspaceSession | undefined;
let initialized = false;

let saveTimer: number | undefined;
let dirty: Draft | undefined;
let saving: Promise<void> | undefined;
let persisted: Draft | undefined;

// IndexedDB may cancel in-flight work at navigation. Keep only the active
// unsaved tab, scoped to this browser tab and the database generation.
function preservePendingEdit() {
  const { workspace, draft } = get();
  if (!session || session.workspace.id !== workspace?.id || !workspace.storage)
    return;
  const current = draft.tabs.find((entry) => entry.id === draft.current);
  const previous = persisted?.tabs.find((entry) => entry.id === draft.current);
  if (current && current.text !== previous?.text) {
    try {
      sessionStorage.setItem(
        "sql-lab-edit:" + workspace.storage,
        JSON.stringify({ current, previous: previous?.text }),
      );
    } catch {
      /* The regular durable save still runs when session storage is full. */
    }
  }
  void flushDraft();
}

function recoverPendingEdit(workspace: Workspace, draft: Draft) {
  const key = "sql-lab-edit:" + workspace.storage;
  const raw = sessionStorage.getItem(key);
  if (!raw) return false;
  sessionStorage.removeItem(key);
  try {
    const { current, previous } = JSON.parse(raw);
    if (typeof current?.text !== "string" || typeof current.title !== "string")
      return false;
    const saved = draft.tabs.find((entry) => entry.id === current.id);
    if (saved?.text === current.text) return false;
    if (saved && saved.text === previous) {
      saveDraft({
        ...draft,
        current: saved.id,
        tabs: draft.tabs.map((entry) =>
          entry === saved ? { ...saved, text: current.text } : entry,
        ),
      });
    } else {
      addTab(current.text, "Recovered · " + current.title);
    }
    return true;
  } catch {
    return false;
  }
}

export function flushDraft() {
  window.clearTimeout(saveTimer);
  saveTimer = undefined;
  const draft = dirty;
  const owner = session;
  if (!draft || !owner) return saving;
  dirty = undefined;
  saving = metadata()
    .then(async (db) => {
      await db.put("drafts", draft, owner.workspace.id);
      if (session === owner) persisted = draft;
      if (get().storageNote?.startsWith("Could not save query drafts."))
        show({ storageNote: undefined });
    })
    .catch((error: unknown) => {
      if (session !== owner || get().draft !== draft) return;
      dirty = draft;
      show({
        storageNote: `Could not save query drafts. ${normalizeError(error).message}`,
      });
    });
  return saving;
}

function saveDraft(draft: Draft, typing = false) {
  if (
    !session ||
    session.workspace.id !== get().workspace?.id ||
    get().mode !== "ready"
  )
    return;
  show({ draft });
  dirty = draft;
  // Bound pending time even while typing continuously.
  if (typing) saveTimer ??= window.setTimeout(flushDraft, 180);
  else void flushDraft();
}

export function addTab(text?: string, title?: string) {
  const draft = get().draft;
  let index = draft.tabs.length + 1;
  while (draft.tabs.some((entry) => entry.title === `Query ${index}`)) index++;
  const entry = tab(text, title ?? `Query ${index}`);
  saveDraft({ ...draft, tabs: [...draft.tabs, entry], current: entry.id });
}

export function selectTab(id: string) {
  const draft = get().draft;
  if (draft.tabs.some((entry) => entry.id === id))
    saveDraft({ ...draft, current: id });
}

export function closeTab(id: string) {
  const draft = get().draft;
  const index = draft.tabs.findIndex((entry) => entry.id === id);
  if (index < 0) return;
  const tabs = draft.tabs.filter((entry) => entry.id !== id);
  if (!tabs.length) tabs.push(tab());
  const current =
    draft.current === id
      ? tabs[Math.min(index, tabs.length - 1)].id
      : draft.current;
  saveDraft({ ...draft, tabs, current });
}

export function updateTab(id: string, text: string) {
  const draft = get().draft;
  if (!draft.tabs.some((entry) => entry.id === id && entry.text !== text))
    return;
  saveDraft(
    {
      ...draft,
      tabs: draft.tabs.map((entry) =>
        entry.id === id ? { ...entry, text } : entry,
      ),
    },
    true,
  );
}

export function clearHistory() {
  saveDraft({ ...get().draft, history: [] });
}

function appendHistory(draft: Draft, entry: History) {
  const byteBudget = 4 * 1024 * 1024;
  const encoder = new TextEncoder();
  if (encoder.encode(entry.sql).length > byteBudget) return draft;
  let bytes = 0;
  const history = [entry, ...draft.history].slice(0, 500).filter((item) => {
    bytes += encoder.encode(item.sql).length;
    return bytes <= byteBudget;
  });
  return { ...draft, history };
}

export function setTheme(theme: State["theme"]) {
  show({ theme });
  void metadata()
    .then((db) => db.put("settings", theme, "theme"))
    .catch(() => undefined);
}

function usable() {
  if (!session?.client.available || get().mode !== "ready")
    throw new Error("Open a workspace first.");
  if (get().busy) throw new Error("A database operation is already running.");
  return session;
}

async function refresh(owner: WorkspaceSession) {
  if (owner.client.state === "none" || owner.client.state === "active") {
    try {
      show({ catalog: await owner.client.send({ op: "catalog" }) });
    } catch (error) {
      show({
        storageNote: `Could not refresh the schema. ${normalizeError(error).message}`,
      });
    }
  }
}

async function withSession<T>(action: (owner: WorkspaceSession) => Promise<T>) {
  const owner = usable();
  show({ busy: true, slow: false });
  const warning = window.setTimeout(() => show({ slow: true }), 1500);
  try {
    return await action(owner);
  } finally {
    window.clearTimeout(warning);
    show({
      busy: false,
      slow: false,
      state: owner.client.state,
      mode: owner.client.available ? "ready" : "failed",
    });
  }
}

export function databaseAction<T extends Operation>(
  request: T,
  updateCatalog = false,
): Promise<ResponseData[T["op"]]> {
  return withSession(async (owner) => {
    const data = await owner.client.send(request);
    if (updateCatalog) await refresh(owner);
    return data;
  });
}

export async function runSql(sql: string, imported = false, selection = false) {
  if (get().busy || get().mode !== "ready" || !sql.trim()) return;
  const active = get().draft.tabs.find(
    (entry) => entry.id === get().draft.current,
  );
  await withSession(async (owner) => {
    show({
      lastRun: {
        sql,
        tab: active,
        kind: imported
          ? "script"
          : selection
            ? "selection"
            : active?.text === sql
              ? "query"
              : "command",
      },
      error: undefined,
      execution: undefined,
      selectedSet: 0,
      panel: "results",
      storageNote: undefined,
    });
    const started = performance.now();
    const history: History = {
      id: crypto.randomUUID(),
      sql,
      timestamp: Date.now(),
      duration: 0,
    };
    try {
      const execution = await owner.client.send({
        op: "execute",
        sql,
        imported,
      });
      history.duration = execution.duration;
      const selectedSet = execution.results.findIndex(
        (result) => result.columns.length > 0,
      );
      show({
        execution,
        selectedSet: Math.max(0, selectedSet),
        panel: selectedSet < 0 ? "messages" : "results",
      });
      await refresh(owner);
    } catch (error) {
      const issue =
        error instanceof DatabaseFailure ? error.issue : normalizeError(error);
      history.duration = performance.now() - started;
      history.error = issue.code || issue.message;
      show({ error: issue, panel: "messages" });
      await refresh(owner);
    }
    const draft = get().draft;
    saveDraft(appendHistory(draft, history));
  });
}

export async function runPlan(sql: string) {
  if (get().busy || get().mode !== "ready" || !sql.trim()) return;
  show({
    lastRun: {
      sql: "EXPLAIN (FORMAT TEXT) " + sql,
      tab: get().draft.tabs.find((entry) => entry.id === get().draft.current),
      kind: "plan",
    },
  });
  try {
    const started = performance.now();
    const result = await databaseAction({ op: "plan", sql });
    show({
      execution: {
        results: [result],
        duration: performance.now() - started,
        notices: [],
      },
      error: undefined,
      panel: "results",
      selectedSet: 0,
    });
  } catch (error) {
    show({
      error:
        error instanceof DatabaseFailure ? error.issue : normalizeError(error),
      execution: undefined,
      panel: "messages",
    });
  }
}

export function stopQuery() {
  session?.client.terminate(
    "Execution stopped. Reopen the workspace to recover. Recent or uncommitted changes may have been lost.",
  );
}

function present(
  owner: WorkspaceSession,
  draft: Draft,
  workspaces = get().workspaces,
) {
  show({
    workspace: owner.workspace,
    datasetNote: owner.datasetNote,
    workspaces,
    version: owner.initial.version,
    catalog: owner.initial.catalog,
    mode: "ready",
    state: owner.client.state,
    draft,
    lastRun: undefined,
    execution: undefined,
    error: undefined,
    panel: "results",
    selectedSet: 0,
    busy: false,
    storageNote: undefined,
  });
  sessionStorage.setItem("sql-lab-current", owner.workspace.id);
}

export async function openWorkspace(id: string, runExample = false) {
  if (get().busy) return;
  if (session?.client.available && session.client.state !== "none") {
    throw new Error(
      "Commit or roll back the current transaction before switching workspaces.",
    );
  }
  show({
    mode: "opening",
    busy: true,
    datasetNote: undefined,
    error: undefined,
    storageNote: undefined,
  });
  try {
    await flushDraft();
    if (dirty) {
      show({ mode: "ready", busy: false, panel: "messages" });
      return;
    }
    const db = await metadata();
    const workspace = await db.get("workspaces", id);
    if (!workspace) throw new Error("This workspace is unavailable.");
    await session?.close();
    session = undefined;
    show({
      workspace,
      draft: draftFor(),
      lastRun: undefined,
      catalog: emptyCatalog,
      execution: undefined,
      panel: "results",
      version: "",
    });
    session = await WorkspaceSession.attach(id);
    const saved = await db.get("drafts", id);
    const { dataset, version } = session.workspace;
    const starter =
      dataset === "empty" ? "" : examplesFor(dataset, version)[0].sql;
    const draft = saved ?? draftFor(starter);
    persisted = draft;
    present(session, draft, await listWorkspaces());
    // Page-exit drafts were keyed by the generation that opened this tab.
    const recovered = recoverPendingEdit(
      workspace.storage ? workspace : session.workspace,
      draft,
    );
    if (runExample && !recovered && !saved && starter && !workspace.storage)
      await runSql(starter);
  } catch (error) {
    show({
      mode: "failed",
      state: "unknown",
      busy: false,
      error: normalizeError(error),
      panel: "messages",
    });
  }
}

export async function initializeWorkbench() {
  if (initialized) return;
  initialized = true;
  window.addEventListener("pagehide", preservePendingEdit);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) void flushDraft();
  });
  try {
    const workspaces = await listWorkspaces();
    const db = await metadata();
    const theme = await db.get("settings", "theme");
    if (theme === "dark" || theme === "light") show({ theme });
    show({ workspaces });
    for (const path of await db.getAll("cleanup"))
      void cleanStorage(path).catch(() => undefined);
    const last = sessionStorage.getItem("sql-lab-current");
    await openWorkspace(
      workspaces.find((entry) => entry.id === last)?.id ?? workspaces[0].id,
      true,
    );
  } catch (error) {
    show({ mode: "failed", error: normalizeError(error), panel: "messages" });
  }
}

export async function openDatasetWorkspace(dataset: DatasetId) {
  if (get().busy) return;
  if (session?.client.available && session.client.state !== "none") {
    throw new Error(
      "Commit or roll back the current transaction before switching workspaces.",
    );
  }
  const entry = datasets.find((item) => item.id === dataset);
  if (!entry) throw new Error("That dataset is unavailable.");
  const existingList = await listWorkspaces();
  const preferredId = `${dataset}-lab`;
  const existing =
    existingList.find((item) => item.id === preferredId) ??
    existingList.find((item) => item.dataset === dataset);
  if (existing) {
    await openWorkspace(existing.id, true);
    return;
  }
  const titles = new Set(existingList.map((item) => item.title.toLowerCase()));
  const base = `${entry.title} Lab`;
  let title = base;
  for (let i = 2; titles.has(title.toLowerCase()); i++) title = `${base} ${i}`;
  const db = await metadata();
  const id = (await db.get("workspaces", preferredId))
    ? (crypto.randomUUID() as string)
    : preferredId;
  const workspace = makeWorkspace(title, dataset, id);
  await db.add("workspaces", workspace, workspace.id);
  show({ workspaces: await listWorkspaces() });
  await openWorkspace(workspace.id, true);
}

export async function createWorkspace(title: string, dataset: DatasetId) {
  const name = title.trim();
  if (!name || name.length > 64)
    throw new Error("Enter a workspace name between 1 and 64 characters.");
  if (get().state === "active" || get().state === "aborted") {
    throw new Error(
      "Resolve the current transaction before creating a workspace.",
    );
  }
  const workspace = makeWorkspace(name, dataset);
  await (await metadata()).add("workspaces", workspace, workspace.id);
  show({ workspaces: await listWorkspaces() });
  await openWorkspace(workspace.id, true);
  if (get().mode !== "ready" || get().workspace?.id !== workspace.id)
    throw new Error(
      get().error?.message ??
        get().storageNote ??
        "The workspace could not open.",
    );
}

export async function replaceWorkspace(file?: File) {
  const current = get().workspace;
  if (!current || get().busy) return;
  show({ busy: true });
  try {
    const snapshot = file ? await unpackSnapshot(file) : undefined;
    if (session?.workspace.id === current.id) {
      await session.replace(snapshot);
    } else {
      session = await WorkspaceSession.recover(current.id, snapshot);
    }
    present(session, get().draft, await listWorkspaces());
  } finally {
    show({ busy: false });
  }
}

export async function exportWorkspace() {
  return withSession(async (owner) =>
    packSnapshot(await owner.client.send({ op: "snapshot" }), owner.workspace),
  );
}

export async function deleteWorkspace() {
  const owner = usable();
  if (owner.client.state !== "none")
    throw new Error(
      "Resolve the current transaction before deleting this workspace.",
    );
  show({ busy: true });
  try {
    await flushDraft();
    dirty = undefined;
    await removeWorkspace(owner.workspace);
    await owner.close().catch(() => undefined);
    session = undefined;
    if (owner.workspace.storage)
      void cleanStorage(owner.workspace.storage).catch(() => undefined);
    const workspaces = await listWorkspaces();
    show({ workspaces, busy: false });
    await openWorkspace(workspaces[0].id, true);
  } finally {
    show({ busy: false });
  }
}
