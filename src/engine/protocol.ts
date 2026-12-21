import { z } from "zod";

export const SQL_LIMIT = 1024 * 1024;
export const FILE_LIMIT = 10 * 1024 * 1024;
export const ROW_LIMIT = 1000;
export const SNAPSHOT_LIMIT = 64 * 1024 * 1024;
export const ENGINE_VERSION = "0.6.2";
export type Value = string | number | boolean | null;
export type DbState = "none" | "active" | "aborted" | "unknown";
export type DatabaseError = {
  message: string;
  code?: string;
  detail?: string;
  hint?: string;
  position?: number;
};
export type Result = {
  columns: { name: string; typeOid: number }[];
  rows: Value[][];
  command?: string;
  affectedRows?: number;
  rowCount: number;
  truncated: boolean;
};
export type Column = {
  name: string;
  dataType: string;
  nullable: boolean;
  defaultValue: string | null;
  generated: boolean;
  identity: string | null;
};
export type Relation = {
  schema: string;
  name: string;
  kind: "Table" | "View" | "Materialized view" | "Foreign table" | "Sequence";
  columns: Column[];
  key: string[];
  constraints: { name: string; definition: string }[];
  indexes: { name: string; definition: string }[];
  triggers: { name: string; definition: string }[];
};
export type ForeignKey = {
  name: string;
  sourceSchema: string;
  source: string;
  sourceColumns: string[];
  targetSchema: string;
  target: string;
  targetColumns: string[];
};
export type Catalog = {
  schemas: string[];
  relations: Relation[];
  routines: { schema: string; name: string; args: string; kind: string }[];
  foreignKeys: ForeignKey[];
};
export const emptyCatalog: Catalog = {
  schemas: [],
  relations: [],
  routines: [],
  foreignKeys: [],
};
export type Execution = {
  results: Result[];
  notices: DatabaseError[];
  duration: number;
};
export type Evaluation = {
  output?: Result;
  passed: boolean;
  checked: number;
  total: number;
  message: string;
};

const sql = z.string().trim().min(1).max(FILE_LIMIT);
const submittedSql = z
  .string()
  .max(FILE_LIMIT)
  .refine((value) => value.trim().length > 0, "Enter SQL first.");
const value = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const statement = z.object({
  sql,
  params: z.array(value).max(8192),
  rowNumber: z.number().int().positive().optional(),
});
const target = z.object({ schema: z.string().min(1), name: z.string().min(1) });
export const operation = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("open"),
    fresh: z.boolean().optional(),
    storage: z
      .string()
      .regex(/^[a-z0-9-]{1,80}$/)
      .optional(),
    seed: z.string().max(FILE_LIMIT).optional(),
    snapshot: z
      .instanceof(Blob)
      .refine((blob) => blob.size <= SNAPSHOT_LIMIT)
      .optional(),
  }),
  z.object({
    op: z.literal("execute"),
    sql: submittedSql,
    imported: z.boolean().optional(),
  }),
  z.object({ op: z.literal("catalog") }),
  z.object({ op: z.literal("practicePreview"), challenge: z.string().min(1) }),
  z.object({ op: z.literal("query"), statement }),
  z.object({
    op: z.literal("mutate"),
    statements: z.array(statement).min(1).max(1000),
    singleRow: z.boolean().optional(),
  }),
  z.object({ op: z.literal("design"), target, existing: z.boolean(), sql }),
  z.object({ op: z.literal("plan"), sql: submittedSql }),
  z.object({
    op: z.literal("evaluate"),
    challenge: z.string().min(1),
    sql: submittedSql,
  }),
  z.object({ op: z.literal("snapshot") }),
  z.object({ op: z.literal("close") }),
]);
export type Operation = z.infer<typeof operation>;
export const requestEnvelope = z.object({
  id: z.number().int().positive(),
  generation: z.string().uuid(),
  request: operation,
});
export type ResponseData = {
  open: { catalog: Catalog; version: string };
  execute: Execution;
  catalog: Catalog;
  practicePreview: Result;
  query: Result;
  mutate: number;
  design: void;
  plan: Result;
  evaluate: Evaluation;
  snapshot: Blob;
  close: void;
};
export type Response = {
  id: number;
  generation: string;
  state: DbState;
} & (
  | {
      [K in keyof ResponseData]: { ok: true; op: K; data: ResponseData[K] };
    }[keyof ResponseData]
  | { ok: false; error: DatabaseError }
);

export function normalizeError(error: unknown): DatabaseError {
  if (!error || typeof error !== "object") return { message: String(error) };
  const fields = error as Record<string, unknown>;
  const position = Number(fields.position);
  return {
    message:
      typeof fields.message === "string"
        ? fields.message
        : "The database operation failed.",
    code: typeof fields.code === "string" ? fields.code : undefined,
    detail: typeof fields.detail === "string" ? fields.detail : undefined,
    hint: typeof fields.hint === "string" ? fields.hint : undefined,
    position: position > 0 ? position : undefined,
  };
}
