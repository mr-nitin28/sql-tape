import { openDB } from "idb";
import type { DBSchema } from "idb";
import type { DatasetId } from "../datasets/manifests";
import { datasets } from "../datasets/manifests";

export type Workspace = {
  id: string;
  title: string;
  dataset: DatasetId;
  version: number;
  restored?: boolean;
  storage: string | null;
  createdAt: number;
};
export type Tab = { id: string; title: string; text: string };
export type History = {
  id: string;
  sql: string;
  timestamp: number;
  duration: number;
  error?: string;
};
export type Draft = { tabs: Tab[]; current: string; history: History[] };
export type Progress = { passed: boolean; attempts: number };
export type Assessment = {
  deadline: number;
  ids: string[];
  attempted: string[];
  correct: string[];
  submitted: boolean;
};

interface LocalDb extends DBSchema {
  workspaces: { key: string; value: Workspace };
  drafts: { key: string; value: Draft };
  progress: { key: string; value: Progress };
  settings: { key: string; value: Assessment | "light" | "dark" };
  cleanup: { key: string; value: string };
}

let connection: ReturnType<typeof openDB<LocalDb>> | undefined;
export function metadata() {
  connection ??= openDB<LocalDb>("sql-workbench-metadata", 1, {
    upgrade(db) {
      db.createObjectStore("workspaces");
      db.createObjectStore("drafts");
      db.createObjectStore("progress");
      db.createObjectStore("settings");
      db.createObjectStore("cleanup");
    },
  });
  return connection;
}

export function makeWorkspace(
  title: string,
  dataset: DatasetId,
  id = crypto.randomUUID() as string,
): Workspace {
  return {
    id,
    title,
    dataset,
    version: datasets.find((entry) => entry.id === dataset)?.version ?? 1,
    storage: null,
    createdAt: Date.now(),
  };
}

export async function listWorkspaces() {
  const db = await metadata();
  const tx = db.transaction("workspaces", "readwrite");
  const list = await tx.store.getAll();
  if (!list.length) {
    const first = makeWorkspace("Company Lab", "company", "company-lab");
    await tx.store.add(first, first.id);
    list.push(first);
  }
  await tx.done;
  return list.sort((a, b) => a.createdAt - b.createdAt);
}

export async function acquireWorkspace(
  id: string,
): Promise<() => Promise<void>> {
  if (!navigator.locks)
    throw new Error(
      "Persistent workspaces require Web Locks. Use a supported browser on HTTPS or localhost.",
    );
  return new Promise((resolve, reject) => {
    const ownership = navigator.locks.request(
      `sql-workbench:${id}`,
      { ifAvailable: true },
      (lock) => {
        if (!lock) {
          reject(
            new Error(
              "This workspace is open in another browser tab. Close that tab or choose another workspace.",
            ),
          );
          return;
        }
        return new Promise<void>((release) =>
          resolve(async () => {
            release();
            await ownership;
          }),
        );
      },
    );
    void ownership.catch(reject);
  });
}

function storageName(storage: string) {
  return `/pglite/${storage}`;
}

export async function storageExists(storage: string) {
  return new Promise<boolean>((resolve, reject) => {
    const open = indexedDB.open(storageName(storage));
    let existed = true;
    open.onupgradeneeded = () => {
      existed = false;
      open.transaction?.abort();
    };
    open.onsuccess = () => {
      open.result.close();
      resolve(true);
    };
    open.onerror = () => {
      if (existed) reject(open.error);
      else resolve(false);
    };
  });
}

export function deleteStorage(storage: string) {
  return new Promise<boolean>((resolve) => {
    const removal = indexedDB.deleteDatabase(storageName(storage));
    removal.onsuccess = () => resolve(true);
    removal.onerror = removal.onblocked = () => resolve(false);
  });
}

export async function cleanStorage(storage: string) {
  if (await deleteStorage(storage))
    await (await metadata()).delete("cleanup", storage);
}

export async function replacePointer(workspace: Workspace, storage: string) {
  const replacement = { ...workspace, storage };
  const db = await metadata();
  const tx = db.transaction(["workspaces", "cleanup"], "readwrite");
  await tx.objectStore("workspaces").put(replacement, replacement.id);
  if (workspace.storage)
    await tx.objectStore("cleanup").put(workspace.storage, workspace.storage);
  await tx.done;
  return replacement;
}

export async function removeWorkspace(workspace: Workspace) {
  const db = await metadata();
  const tx = db.transaction(["workspaces", "drafts", "cleanup"], "readwrite");
  await tx.objectStore("workspaces").delete(workspace.id);
  await tx.objectStore("drafts").delete(workspace.id);
  if (workspace.storage)
    await tx.objectStore("cleanup").put(workspace.storage, workspace.storage);
  await tx.done;
}
