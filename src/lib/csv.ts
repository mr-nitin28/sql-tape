import Papa from "papaparse";
import type { Relation, Result, Value } from "../engine/protocol";
import { ident, qualified } from "./sql";

export const NULL_MARKER = "\\N";
export const CSV_ROWS = 1000;

export function csvText(result: Result, safe = true) {
  const encode = (value: Value) => {
    if (value === null) return NULL_MARKER;
    return typeof value === "string" && value.startsWith("\\")
      ? "\\" + value
      : value;
  };
  return Papa.unparse(
    [
      result.columns.map(({ name }) => name),
      ...result.rows.map((row) => row.map(encode)),
    ],
    { escapeFormulae: safe, quotes: true },
  );
}

export function parseCsv(text: string) {
  const parsed = Papa.parse<string[]>(text.replace(/(?:\r\n|\n|\r)$/, ""), {
    delimiter: ",",
  });
  if (parsed.errors.length) {
    const issue = parsed.errors[0];
    throw new Error(`CSV record ${(issue.row ?? 0) + 1}: ${issue.message}`);
  }
  const [header, ...records] = parsed.data;
  if (!header?.length || !records.length)
    throw new Error("The CSV needs a header and at least one data row.");
  if (header.some((name) => !name) || new Set(header).size !== header.length)
    throw new Error("CSV headers must be non-empty and unique.");
  if (records.length > CSV_ROWS)
    throw new Error("Import at most 1,000 data rows at a time.");
  for (const [index, row] of records.entries()) {
    if (row.length !== header.length)
      throw new Error(
        `CSV row ${index + 2} has ${row.length} values. Expected ${header.length}.`,
      );
  }
  return { header, records };
}

export function csvStatements(
  relation: Relation,
  file: ReturnType<typeof parseCsv>,
  mapping: string[],
) {
  const names = mapping.filter(Boolean);
  if (
    !names.length ||
    new Set(names).size !== names.length ||
    names.some(
      (name) =>
        !relation.columns.some(
          (col) => col.name === name && !col.generated && col.identity !== "a",
        ),
    )
  ) {
    throw new Error(
      "Map at least one CSV header to a distinct writable column.",
    );
  }
  const indexes = mapping.flatMap((name, index) => (name ? [index] : []));
  const placeholders = names.map((_, index) => `$${index + 1}`);
  const sql = `INSERT INTO ${qualified(relation.schema, relation.name)} (${names.map(ident).join(", ")}) VALUES (${placeholders.join(", ")})`;
  return file.records.map((row, index) => ({
    sql,
    rowNumber: index + 2,
    params: indexes.map((column) =>
      row[column] === NULL_MARKER
        ? null
        : row[column].startsWith("\\\\")
          ? row[column].slice(1)
          : row[column],
    ),
  }));
}

export function download(blob: Blob, name: string) {
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function safeFilename(name: string) {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-|-$/g, "") || "workspace"
  );
}
