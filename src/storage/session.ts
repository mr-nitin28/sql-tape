import { expansionFor, seedFor } from "../datasets/manifests";
import { expansionCheck } from "../datasets/expansion";
import { WorkerClient } from "../engine/worker-client";
import type { ResponseData } from "../engine/protocol";
import {
  acquireWorkspace,
  cleanStorage,
  metadata,
  replacePointer,
  storageExists,
} from "./local";
import type { Workspace } from "./local";

async function initializeGeneration(
  workspace: Workspace,
  snapshot?: Blob,
  append?: string,
) {
  const storage = "sql-lab-blocks-" + crypto.randomUUID();
  const client = new WorkerClient();
  try {
    const initial = await client.send(
      {
        op: "open",
        storage,
        fresh: true,
        snapshot,
        seed: snapshot ? append : seedFor(workspace.dataset, workspace.version),
      },
      45000,
    );
    const ready = await replacePointer(
      { ...workspace, restored: Boolean(snapshot && !append) },
      storage,
    );
    return { workspace: ready, client, initial };
  } catch (error) {
    await client.close().catch(() => undefined);
    await cleanStorage(storage).catch(() => undefined);
    throw error;
  }
}

export class WorkspaceSession {
  datasetNote?: string;
  private constructor(
    public workspace: Workspace,
    public client: WorkerClient,
    public initial: ResponseData["open"],
    private readonly release: () => Promise<void>,
  ) {}

  static async attach(id: string) {
    const release = await acquireWorkspace(id);
    let client: WorkerClient | undefined;
    try {
      const workspace = await (await metadata()).get("workspaces", id);
      if (!workspace)
        throw new Error("This workspace was deleted in another tab.");
      if (workspace.storage) {
        if (!(await storageExists(workspace.storage))) {
          throw new Error(
            "The stored database is missing. Restore a snapshot or reset this workspace.",
          );
        }
        client = new WorkerClient();
        const initial = await client.send(
          { op: "open", storage: workspace.storage },
          45000,
        );
        const session = new WorkspaceSession(
          workspace,
          client,
          initial,
          release,
        );
        await session.expandLab();
        return session;
      }
      const ready = await initializeGeneration(
        expansionFor(workspace.dataset, workspace.version)
          ? { ...workspace, version: 2 }
          : workspace,
      );
      return new WorkspaceSession(
        ready.workspace,
        ready.client,
        ready.initial,
        release,
      );
    } catch (error) {
      await client?.close().catch(() => undefined);
      await release();
      throw error;
    }
  }

  private async expandLab() {
    const { dataset, version, storage, restored } = this.workspace;
    const addition = expansionFor(dataset, version);
    if (!addition || !storage || restored) return;
    try {
      const statement = await expansionCheck(dataset, this.initial.catalog);
      if (
        !statement ||
        (await this.client.send({ op: "query", statement })).rows[0]?.[0] !==
          true
      ) {
        this.datasetNote =
          "Kept the original data because the schema or sample IDs changed. Use New workspace for the expanded dataset.";
        return;
      }
      // Keep the source worker and Web Lock until a complete copy, including
      // user changes, has been opened and the new pointer committed atomically.
      const snapshot = await this.client.send({ op: "snapshot" });
      await this.replace(snapshot, addition.sql);
      this.datasetNote =
        "Added more practice rows to this workspace. Your existing rows and tabs are preserved.";
    } catch {
      this.datasetNote =
        "Could not add practice rows. The original database is still open. Use New workspace for a fresh copy.";
    }
  }

  static async recover(id: string, snapshot?: Blob) {
    const release = await acquireWorkspace(id);
    try {
      const workspace = await (await metadata()).get("workspaces", id);
      if (!workspace)
        throw new Error("This workspace was deleted in another tab.");
      const ready = await initializeGeneration(workspace, snapshot);
      if (workspace.storage)
        void cleanStorage(workspace.storage).catch(() => undefined);
      return new WorkspaceSession(
        ready.workspace,
        ready.client,
        ready.initial,
        release,
      );
    } catch (error) {
      await release();
      throw error;
    }
  }

  async replace(snapshot?: Blob, append?: string) {
    if (this.client.available && this.client.state !== "none")
      throw new Error(
        "Resolve the transaction before replacing this workspace.",
      );
    const previous = this.workspace.storage;
    const ready = await initializeGeneration(
      append ? { ...this.workspace, version: 2 } : this.workspace,
      snapshot,
      append,
    );
    await this.client.close().catch(() => undefined);
    this.client = ready.client;
    this.workspace = ready.workspace;
    this.initial = ready.initial;
    this.datasetNote = undefined;
    if (previous) void cleanStorage(previous).catch(() => undefined);
  }

  async close() {
    try {
      await this.client.close();
    } finally {
      await this.release();
    }
  }
}
