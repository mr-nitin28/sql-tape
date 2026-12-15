import { operation } from "./protocol";
import type {
  DatabaseError,
  DbState,
  Operation,
  Response,
  ResponseData,
} from "./protocol";

type Pending = {
  op: Operation["op"];
  resolve: (data: never) => void;
  reject: (error: Error) => void;
  timer?: number;
};

export class DatabaseFailure extends Error {
  constructor(public readonly issue: DatabaseError) {
    super(issue.message);
  }
}

export class WorkerClient {
  private readonly worker = new Worker(
    new URL("./db.worker.ts", import.meta.url),
    { type: "module" },
  );
  private readonly generation = crypto.randomUUID();
  private readonly pending = new Map<number, Pending>();
  private nextId = 0;
  private disposed = false;
  state: DbState = "unknown";

  constructor() {
    this.worker.onmessage = ({ data }: MessageEvent<Response>) => {
      if (data.generation !== this.generation) return;
      const pending = this.pending.get(data.id);
      if (!pending) return;
      this.pending.delete(data.id);
      window.clearTimeout(pending.timer);
      this.state = data.state;
      if (!data.ok) pending.reject(new DatabaseFailure(data.error));
      else if (pending.op === data.op) pending.resolve(data.data as never);
      else
        pending.reject(
          new Error("The database worker returned an unexpected response."),
        );
    };
    this.worker.onerror = (event) =>
      this.terminate(event.message || "The database worker failed.");
    this.worker.onmessageerror = () =>
      this.terminate("The browser could not read the database response.");
  }

  get available() {
    return !this.disposed;
  }

  send<T extends Operation>(
    request: T,
    timeout?: number,
  ): Promise<ResponseData[T["op"]]> {
    if (this.disposed)
      return Promise.reject(new Error("The database session is closed."));
    const parsed = operation.safeParse(request);
    if (!parsed.success)
      return Promise.reject(
        new Error(
          parsed.error.issues[0]?.message ?? "Invalid database request.",
        ),
      );
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const timer =
        timeout === undefined
          ? undefined
          : window.setTimeout(() => {
              this.terminate(
                "The database exceeded its time budget. The worker was stopped.",
              );
            }, timeout);
      this.pending.set(id, { op: request.op, resolve, reject, timer });
      try {
        this.worker.postMessage({
          id,
          generation: this.generation,
          request: parsed.data,
        });
      } catch (error) {
        this.pending.delete(id);
        window.clearTimeout(timer);
        reject(error);
      }
    });
  }

  async close() {
    try {
      if (!this.disposed) await this.send({ op: "close" }, 30000);
    } finally {
      this.terminate("The database session closed.");
    }
  }

  terminate(message: string) {
    if (this.disposed) return;
    this.disposed = true;
    this.state = "unknown";
    this.worker.terminate();
    for (const item of this.pending.values()) {
      window.clearTimeout(item.timer);
      item.reject(new Error(message));
    }
    this.pending.clear();
  }
}
