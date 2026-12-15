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
) {
  const result = await db.query(sql);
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
    const result = formatResult(
      await db.query(
        `SELECT * FROM ${qualified(relation.schema, relation.name)} LIMIT 2001`,
        [],
        options,
      ),
      2000,
    );
    if (result.truncated)
      throw new Error("The modified dataset is too large to evaluate.");
    state.push(canonicalRows(result, false));
  }
  return JSON.stringify({ catalog, state });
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
  for (const [index, fixture] of fixtures.entries()) {
    const expected = await withFixture<{ result: Result } | { state: string }>(
      challenge,
      fixture,
      snapshot,
      (db, options) =>
        challenge.kind === "read"
          ? read(db, challenge.reference, options).then((result) => ({
              result,
            }))
          : stateAfter(db, challenge.reference, options, false).then(
              (state) => ({ state }),
            ),
    );
    let mismatch = "";
    await withFixture(challenge, fixture, snapshot, async (db, options) => {
      try {
        if ("result" in expected) {
          mismatch = compareResults(
            expected.result,
            await read(db, sql, options),
            challenge.ordered,
          );
        } else {
          if (expected.state !== (await stateAfter(db, sql, options, true)))
            mismatch = "The final data or schema differs.";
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
        checked: index + 1,
        total: fixtures.length,
        message: `Fixture ${index + 1}. ${mismatch}`,
      };
  }
  return {
    passed: true,
    checked: fixtures.length,
    total: fixtures.length,
    message: `Passed all ${fixtures.length} fixtures.`,
  };
}
