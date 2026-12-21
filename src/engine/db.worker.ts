import type { PGlite, QueryOptions } from "@electric-sql/pglite";
import {
  design,
  execute,
  explain,
  formatResult,
  mutate,
  openDatabase,
  requireIdle,
  transactionState,
  valueOptions,
} from "./adapter";
import { readCatalog } from "./catalog";
import { normalizeError, requestEnvelope } from "./protocol";
import type { Operation, Response } from "./protocol";

const worker = self as unknown as DedicatedWorkerGlobalScope;
let database: PGlite | undefined;
let disposable = false;
let options: QueryOptions = {};
let queue = Promise.resolve();

declare const __EMPTY_CLUSTER__: string;
async function emptyCluster() {
  if (typeof __EMPTY_CLUSTER__ === "undefined") return;
  try {
    const response = await fetch(
      new URL(__EMPTY_CLUSTER__, worker.location.href),
    );
    if (response.ok) {
      const data = await response.arrayBuffer();
      const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
      const hex = Array.from(hash, (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("");
      if (__EMPTY_CLUSTER__ === "empty-" + hex.slice(0, 16) + ".tar.gz")
        return new Blob([data]);
    }
  } catch {
    /* PGlite can initialize a clean database locally. */
  }
}

async function dispatch(request: Operation) {
  if (request.op === "evaluate") {
    const { evaluate } = await import("../content/evaluate");
    return evaluate(request.challenge, request.sql, await emptyCluster());
  }
  if (request.op === "open") {
    if (database) throw new Error("This worker already owns a session.");
    const snapshot =
      request.snapshot ?? (request.fresh ? await emptyCluster() : undefined);
    database = await openDatabase({ ...request, snapshot });
    disposable = !request.storage;
    options = await valueOptions(database);
    const { rows } = await database.query<{ version: string }>(
      "SELECT current_setting('server_version') AS version",
    );
    return { catalog: await readCatalog(database), version: rows[0].version };
  }
  if (!database) throw new Error("The database session is closed.");
  switch (request.op) {
    case "practicePreview": {
      if (!disposable) throw new Error("Preview requires an isolated session.");
      const { previewAnswer } = await import("../content/evaluate");
      return previewAnswer(database, options, request.challenge);
    }
    case "execute":
      return execute(database, request.sql, options, request.imported);
    case "catalog":
      return readCatalog(database);
    case "query":
      return formatResult(
        await database.query(
          request.statement.sql,
          request.statement.params,
          options,
        ),
      );
    case "mutate":
      return mutate(database, request);
    case "design":
      return design(database, request);
    case "plan":
      return explain(database, request.sql, options);
    case "snapshot":
      await requireIdle(database);
      return database.dumpDataDir("gzip");
    case "close":
      await database.close();
      database = undefined;
      return;
  }
}

worker.onmessage = (event: MessageEvent<unknown>) => {
  const envelope = requestEnvelope.safeParse(event.data);
  if (!envelope.success) return;
  const { id, generation, request } = envelope.data;
  queue = queue.then(async () => {
    try {
      const data = await dispatch(request);
      const state = database ? await transactionState(database) : "none";
      worker.postMessage({
        id,
        generation,
        state,
        ok: true,
        op: request.op,
        data,
      } as Response);
    } catch (error) {
      const state = database ? await transactionState(database) : "unknown";
      worker.postMessage({
        id,
        generation,
        state,
        ok: false,
        error: normalizeError(error),
      } satisfies Response);
    }
  });
};
