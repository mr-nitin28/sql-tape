import type { PGlite, QueryOptions } from "@electric-sql/pglite";
import { seedFor } from "../datasets/manifests";
import {
  boundSql,
  formatResult,
  openDatabase,
  valueOptions,
} from "../engine/adapter";
import { readCatalog } from "../engine/catalog";
import { normalizeError } from "../engine/protocol";
import type { Evaluation, Result, Value } from "../engine/protocol";
import { qualified } from "../lib/sql";
import { challengeFixtures, challenges } from "./library";
import type { Challenge } from "./library";

const exactNumeric = new Set([20, 21, 23, 1700]);
const textTypes = new Set([25, 1042, 1043]);

function canonical(value: Value, type: number) {
  if (value === null) return [null];
  if (exactNumeric.has(type)) {
    const number = String(value);
    return [
      "numeric",
      number.includes(".")
        ? number.replace(/0+$/, "").replace(/\.$/, "")
        : number,
    ];
  }
  return [textTypes.has(type) ? "text" : type, value];
}

function canonicalRows(result: Result, ordered: boolean) {
  const rows = result.rows.map((row) =>
    JSON.stringify(
      row.map((value, i) => canonical(value, result.columns[i].typeOid)),
    ),
  );
  return ordered ? rows : rows.sort();
}

export function compareResults(
  expected: Result,
  submitted: Result,
  ordered = false,
) {
  if (expected.columns.length !== submitted.columns.length)
    return `The number of result columns differs. Expected ${expected.columns.length}, received ${submitted.columns.length}.`;
  if (expected.truncated || submitted.truncated)
    return "The result exceeded the evaluation row limit.";
  if (expected.rowCount !== submitted.rowCount)
    return `The number of result rows differs. Expected ${expected.rowCount}, received ${submitted.rowCount}. Check filters and duplicate rows.`;
  const left = canonicalRows(expected, ordered);
  const right = canonicalRows(submitted, ordered);
  const first = left.findIndex((row, index) => row !== right[index]);
  return first < 0
    ? ""
    : ordered
      ? `The result values or row order differ at row ${first + 1}. Check ORDER BY and ties.`
      : "The result values or duplicate counts differ. Check column order, NULLs and data types.";
}

async function read(db: PGlite, sql: string, options: QueryOptions) {
  await db.exec("BEGIN READ ONLY");
  try {
    const result = await db.query(sql, [], options);
    if (result.command !== "SELECT" || !result.fields.length)
      throw new Error("Submit a single query that returns rows.");
    return formatResult(result, 2000);
  } finally {
    await db.exec("ROLLBACK");
  }
}

async function stateAfter(
  db: PGlite,
  sql: string,
  options: QueryOptions,
  candidate: boolean,
  withOutput: boolean,
) {
  const result = await db.query(sql, [], options);
  if (
    candidate &&
    !["UPDATE", "INSERT", "DELETE", "CREATE", "ALTER"].includes(
      result.command ?? "",
    )
  ) {
    throw new Error("Submit one statement that makes the requested change.");
  }
  const catalog = await readCatalog(db);
  const state = [];
  for (const relation of catalog.relations) {
    if (relation.kind !== "Table") continue;
    const limit = withOutput ? 5000 : 2000;
    const result = formatResult(
      await db.query(
        `SELECT * FROM ${qualified(relation.schema, relation.name)} LIMIT ${limit + 1}`,
        [],
        options,
      ),
      limit,
    );
    if (result.truncated)
      throw new Error("The modified dataset is too large to evaluate.");
    state.push(canonicalRows(result, false));
  }
  return {
    state: JSON.stringify({ catalog, state }),
    output: withOutput ? formatResult(result, 2000) : undefined,
  };
}

// Only bundled references run on the reusable, disposable preview connection.
// Roll back even a successful RETURNING exercise before showing the next one.
export async function previewAnswer(
  db: PGlite,
  options: QueryOptions,
  id: string,
) {
  const task = challenges.find((item) => item.id === id);
  if (!task) throw new Error("Unknown exercise.");
  if (task.kind === "read") return read(db, task.reference, options);
  await db.exec("BEGIN");
  try {
    return formatResult(await db.query(task.reference, [], options), 2000);
  } finally {
    await db.exec("ROLLBACK");
  }
}

async function withFixture<T>(
  challenge: Challenge,
  fixture: string,
  snapshot: Blob | undefined,
  callback: (db: PGlite, options: QueryOptions) => Promise<T>,
) {
  const db = await openDatabase({
    snapshot,
    seed:
      seedFor(challenge.datasetId, challenge.datasetVersion) + "\n" + fixture,
  });
  try {
    await db.exec("SET statement_timeout = '5s'");
    return await callback(db, await valueOptions(db));
  } finally {
    await db.close();
  }
}

export async function evaluate(
  id: string,
  sql: string,
  snapshot?: Blob,
): Promise<Evaluation> {
  const challenge = challenges.find((entry) => entry.id === id);
  if (!challenge) throw new Error("The selected challenge is unavailable.");
  boundSql(sql);
  const fixtures = challengeFixtures(challenge);
  const withOutput = challenge.difficulty === "medium";
  let output: Result | undefined;
  for (const [index, fixture] of fixtures.entries()) {
    const expected = await withFixture<
      { result: Result } | { state: string; output?: Result }
    >(challenge, fixture, snapshot, (db, options) =>
      challenge.kind === "read"
        ? read(db, challenge.reference, options).then((result) => ({
            result,
          }))
        : stateAfter(db, challenge.reference, options, false, withOutput),
    );
    let mismatch = "";
    await withFixture(challenge, fixture, snapshot, async (db, options) => {
      try {
        if ("result" in expected) {
          const submitted = await read(db, sql, options);
          if (!index && withOutput) output = submitted;
          mismatch = compareResults(
            expected.result,
            submitted,
            challenge.ordered,
          );
        } else {
          const submitted = await stateAfter(
            db,
            sql,
            options,
            true,
            withOutput,
          );
          if (!index) output = submitted.output;
          if (expected.state !== submitted.state)
            mismatch = "The final data or schema differs.";
          else if (expected.output && submitted.output)
            mismatch = compareResults(expected.output, submitted.output);
        }
      } catch (error) {
        const issue = normalizeError(error);
        mismatch = issue.code
          ? `${issue.code}: ${issue.message}`
          : issue.message;
      }
    });
    if (mismatch)
      return {
        passed: false,
        output,
        checked: index + 1,
        total: fixtures.length,
        message: `Fixture ${index + 1}. ${mismatch}`,
      };
  }
  return {
    passed: true,
    output,
    checked: fixtures.length,
    total: fixtures.length,
    message: `Passed all ${fixtures.length} fixtures.`,
  };
}
