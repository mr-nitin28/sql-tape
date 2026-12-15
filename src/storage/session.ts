import { seedFor } from "../datasets/manifests";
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

async function initializeGeneration(workspace: Workspace, snapshot?: Blob) {
  const storage = "sql-lab-blocks-" + crypto.randomUUID();
  const client = new WorkerClient();
  try {
    const initial = await client.send(
      {
        op: "open",
        storage,
        fresh: true,
        snapshot,
        seed: snapshot
          ? undefined
          : seedFor(workspace.dataset, workspace.version),
      },
      45000,
    );
    const ready = await replacePointer(workspace, storage);
    return { workspace: ready, client, initial };
  } catch (error) {
    await client.close().catch(() => undefined);
    await cleanStorage(storage).catch(() => undefined);
    throw error;
  }
}

export class WorkspaceSession {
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
        return new WorkspaceSession(workspace, client, initial, release);
      }
      const ready = await initializeGeneration(workspace);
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

  async replace(snapshot?: Blob) {
    if (this.client.available && this.client.state !== "none")
      throw new Error(
        "Resolve the transaction before replacing this workspace.",
      );
    const previous = this.workspace.storage;
    const ready = await initializeGeneration(this.workspace, snapshot);
    await this.client.close().catch(() => undefined);
    this.client = ready.client;
    this.workspace = ready.workspace;
    this.initial = ready.initial;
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
