import { PGlite } from "@electric-sql/pglite";
import { MemfsFrontendFS } from "@electric-sql/pglite/memfs-frontend";
import { BlockStorage } from "./blocks";
import type { QueryOptions, Results } from "@electric-sql/pglite";
import { readCatalog } from "./catalog";
import { normalizeError, ROW_LIMIT, SQL_LIMIT, FILE_LIMIT } from "./protocol";
import type {
  DatabaseError,
  DbState,
  Execution,
  Operation,
  Result,
  Value,
} from "./protocol";

const asText = (value: string) => value;
const exactTypes = [
  17, 20, 114, 1082, 1083, 1114, 1184, 1186, 1266, 1700, 3802,
];
const syncMessage = new Uint8Array([83, 0, 0, 0, 4]); // PostgreSQL wire protocol Sync
const changeCommands = new Set([
  "INSERT",
  "UPDATE",
  "DELETE",
  "MERGE",
  "COPY",
  "SELECT INTO",
]);

export function boundSql(sql: string, imported = false) {
  const limit = imported ? FILE_LIMIT : SQL_LIMIT;
  if (new TextEncoder().encode(sql).length > limit)
    throw new Error(`SQL exceeds the ${limit / 1048576} MiB limit.`);
  if (!sql.trim()) throw new Error("Enter SQL first.");
}

export async function openDatabase(
  options: {
    storage?: string;
    seed?: string;
    snapshot?: Blob;
    fresh?: boolean;
  } = {},
) {
  const backend = options.storage?.startsWith("sql-lab-blocks-")
    ? new BlockStorage(options.storage, !!options.fresh)
    : undefined;
  const db = await PGlite.create({
    fs: backend ? new MemfsFrontendFS(backend) : undefined,
    dataDir:
      !backend && options.storage ? `idb://${options.storage}` : undefined,
    loadDataDir: options.snapshot,
  }).catch(async (error) => {
    await backend?.close();
    throw error;
  });
  try {
    // A single simple-query batch is atomic for the bundled seed scripts.
    await db.exec(
      "SET statement_timeout = '15s'; SET TIME ZONE 'UTC';\n" +
        (options.seed ?? ""),
    );
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}

export async function transactionState(db: PGlite): Promise<DbState> {
  try {
    const { messages } = await db.execProtocol(syncMessage, {
      syncToFs: false,
    });
    const ready = messages.find((message) => message.name === "readyForQuery");
    const states = { I: "none", T: "active", E: "aborted" } as const;
    const status = ready && "status" in ready ? ready.status : undefined;
    return typeof status === "string" && status in states
      ? states[status as keyof typeof states]
      : "unknown";
  } catch {
    return "unknown";
  }
}

export async function valueOptions(db: PGlite): Promise<QueryOptions> {
  const { rows } = await db.query<{ oid: number }>(
    "SELECT DISTINCT typarray::int AS oid FROM pg_type WHERE typarray <> 0",
  );
  return {
    rowMode: "array",
    parsers: Object.fromEntries(
      [...exactTypes, ...rows.map(({ oid }) => oid)].map((oid) => [
        oid,
        asText,
      ]),
    ),
  };
}

function scalar(value: unknown): Value {
  if (value === null || typeof value === "string" || typeof value === "boolean")
    return value;
  if (typeof value === "number")
    return Number.isFinite(value) ? value : String(value);
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "bigint") return value.toString();
  return JSON.stringify(value) ?? String(value);
}

export function formatResult(
  result: Results<unknown>,
  limit = ROW_LIMIT,
): Result {
  return {
    columns: result.fields.map(({ name, dataTypeID }) => ({
      name,
      typeOid: dataTypeID,
    })),
    rows: result.rows
      .slice(0, limit)
      .map((row) => (row as unknown[]).map(scalar)),
    command: result.command,
    affectedRows:
      result.command && changeCommands.has(result.command)
        ? result.rowCount
        : undefined,
    rowCount: result.rows.length,
    truncated: result.rows.length > limit,
  };
}

export async function execute(
  db: PGlite,
  sql: string,
  options: QueryOptions,
  imported?: boolean,
): Promise<Execution> {
  boundSql(sql, imported);
  const notices: DatabaseError[] = [];
  const start = performance.now();
  const results = await db.exec(sql, {
    ...options,
    onNotice(notice) {
      if (notices.length < 50) notices.push(normalizeError(notice));
    },
  });
  const duration = performance.now() - start;
  // PGlite's affectedRows accumulates across an exec batch. rowCount comes
  // from each statement's own completion tag.
  return {
    results: results.map((result) => formatResult(result)),
    notices,
    duration,
  };
}

export async function requireIdle(db: PGlite) {
  if ((await transactionState(db)) !== "none") {
    throw new Error(
      "Commit or roll back the shared transaction before continuing.",
    );
  }
}

export async function mutate(
  db: PGlite,
  request: Extract<Operation, { op: "mutate" }>,
) {
  await requireIdle(db);
  return db.transaction(async (tx) => {
    let affected = 0;
    for (const item of request.statements) {
      try {
        const result = await tx.query(item.sql, item.params);
        if (request.singleRow && result.rowCount !== 1) {
          throw new Error(
            "The original row changed. Reload the table and try again.",
          );
        }
        affected += result.rowCount ?? 0;
      } catch (error) {
        if (!item.rowNumber) throw error;
        const issue = normalizeError(error);
        throw Object.assign(
          new Error(`CSV row ${item.rowNumber}: ${issue.message}`),
          { ...issue, message: `CSV row ${item.rowNumber}: ${issue.message}` },
        );
      }
    }
    return affected;
  });
}

export async function design(
  db: PGlite,
  request: Extract<Operation, { op: "design" }>,
) {
  await requireIdle(db);
  const before = await readCatalog(db);
  const exists = before.relations.some(
    (relation) =>
      relation.schema === request.target.schema &&
      relation.name === request.target.name &&
      relation.kind === "Table",
  );
  if (exists !== request.existing)
    throw new Error(
      "The table changed. Refresh the schema and reopen the designer.",
    );
  // The preview is a generated batch. Parse each command through PostgreSQL's
  // extended protocol so expressions cannot add statements to the batch.
  const commands = JSON.parse(request.sql) as unknown;
  if (
    !Array.isArray(commands) ||
    commands.length === 0 ||
    !commands.every((command) => typeof command === "string")
  ) {
    throw new Error("Invalid designer command batch.");
  }
  await db.transaction(async (tx) => {
    for (const command of commands) await tx.query(command);
  });
}

export async function explain(db: PGlite, sql: string, options: QueryOptions) {
  boundSql(sql);
  return formatResult(
    await db.query("EXPLAIN (FORMAT TEXT) " + sql, [], options),
  );
}
