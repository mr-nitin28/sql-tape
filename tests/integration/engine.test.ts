import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite, QueryOptions } from "@electric-sql/pglite";
import {
  design,
  execute,
  explain,
  openDatabase,
  transactionState,
  valueOptions,
} from "../../src/engine/adapter";
import { readCatalog } from "../../src/engine/catalog";

let db: PGlite;
let options: QueryOptions;
beforeAll(async () => {
  db = await openDatabase();
  options = await valueOptions(db);
});
afterAll(async () => {
  await db?.close();
});

describe("PostgreSQL workbench", () => {
  it("runs DDL, CRUD, SQLSTATE, abort, savepoint and rollback on one serialized session", async () => {
    const result = await execute(
      db,
      `
      CREATE TABLE students (id integer PRIMARY KEY, name text NOT NULL, marks integer CHECK (marks BETWEEN 0 AND 100));
      INSERT INTO students VALUES (1,'Asha',80),(2,'Ravi',60);
      ALTER TABLE students ADD COLUMN city text DEFAULT 'Agra';
      UPDATE students SET marks = 90 WHERE id = 1;
      SELECT * FROM students ORDER BY id;
    `,
      options,
    );
    expect(result.results.at(-1)?.rows).toEqual([
      [1, "Asha", 90, "Agra"],
      [2, "Ravi", 60, "Agra"],
    ]);
    expect(
      result.results.find((entry) => entry.command === "UPDATE")?.affectedRows,
    ).toBe(1);
    await execute(
      db,
      "BEGIN; SAVEPOINT marks; DELETE FROM students WHERE id=2",
      options,
    );
    expect(await transactionState(db)).toBe("active");
    await execute(db, "ROLLBACK TO marks", options);
    expect(
      (await execute(db, "SELECT COUNT(*) FROM students", options)).results[0]
        .rows,
    ).toEqual([["2"]]);
    await expect(
      execute(db, "INSERT INTO students VALUES (1,'Duplicate',40)", options),
    ).rejects.toMatchObject({ code: "23505" });
    expect(await transactionState(db)).toBe("aborted");
    await execute(db, "ROLLBACK", options);
    expect(await transactionState(db)).toBe("none");
    await expect(
      execute(db, "INSERT INTO students VALUES (20,NULL,50)", options),
    ).rejects.toMatchObject({ code: "23502" });
    await execute(
      db,
      "ALTER TABLE students RENAME TO roster; ALTER TABLE roster RENAME COLUMN marks TO score",
      options,
    );
    const relation = (await readCatalog(db)).relations.find(
      (entry) => entry.name === "roster",
    );
    expect(relation?.columns.map((column) => column.name)).toEqual([
      "id",
      "name",
      "score",
      "city",
    ]);
  });

  it("preserves duplicate labels, exact values, quoted semicolons, and function bodies", async () => {
    const result = await execute(
      db,
      `
      CREATE FUNCTION exact_value() RETURNS text LANGUAGE sql AS $$ SELECT 'with; semicolon'; $$;
      SELECT 1 AS same, 2 AS same, exact_value(), NULL::text, ''::text,
        9223372036854775807::bigint, 1.234567890123456789::numeric, timestamp '2025-01-01 00:00:00.000001';
    `,
      options,
    );
    expect(
      result.results[1].columns.slice(0, 2).map(({ name }) => name),
    ).toEqual(["same", "same"]);
    expect(result.results[1].rows[0]).toEqual([
      1,
      2,
      "with; semicolon",
      null,
      "",
      "9223372036854775807",
      "1.234567890123456789",
      "2025-01-01 00:00:00.000001",
    ]);
  });

  it("derives composite keys and applies quoted designer changes atomically", async () => {
    const target = { schema: "public", name: 'Team "A"' };
    await design(db, {
      op: "design",
      target,
      existing: false,
      sql: JSON.stringify([
        'CREATE TABLE "public"."Team ""A""" ("employee id" int, code int, PRIMARY KEY ("employee id", code))',
        'CREATE TABLE team_member (id int PRIMARY KEY, emp int, code int, FOREIGN KEY (emp, code) REFERENCES "Team ""A""" ("employee id", code))',
      ]),
    });
    const catalog = await readCatalog(db);
    expect(
      catalog.relations.find((table) => table.name === target.name)?.key,
    ).toEqual(["employee id", "code"]);
    expect(
      catalog.foreignKeys.find((key) => key.source === "team_member")
        ?.targetColumns,
    ).toEqual(["employee id", "code"]);
    await expect(
      design(db, {
        op: "design",
        target,
        existing: true,
        sql: JSON.stringify([
          'ALTER TABLE "Team ""A""" ADD COLUMN city text',
          'ALTER TABLE "Team ""A""" ADD COLUMN city text',
        ]),
      }),
    ).rejects.toMatchObject({ code: "42701" });
    expect(
      (await readCatalog(db)).relations
        .find((table) => table.name === target.name)
        ?.columns.map(({ name }) => name),
    ).toEqual(["employee id", "code"]);
  });

  it("returns actual plans and caps displayed rows", async () => {
    const result = await explain(
      db,
      "SELECT * FROM roster WHERE id = 1;",
      options,
    );
    expect(result.columns[0].name).toBe("QUERY PLAN");
    expect(result.rows[0][0]).toMatch(/Scan/);
    const large = (
      await execute(db, "SELECT n FROM generate_series(1,1200) n", options)
    ).results[0];
    expect(large).toMatchObject({ rowCount: 1200, truncated: true });
    expect(large.rows).toHaveLength(1000);
  });

  it("executes views, indexes, procedures, triggers, and recursive CTEs", async () => {
    const response = await execute(
      db,
      `
      CREATE TABLE samples (id int PRIMARY KEY, value int NOT NULL);
      CREATE INDEX samples_value ON samples(value);
      CREATE VIEW report_samples AS SELECT value FROM samples;
      CREATE FUNCTION sample_trim() RETURNS trigger LANGUAGE plpgsql AS $body$
      BEGIN NEW.value := abs(NEW.value); RETURN NEW; END;
      $body$;
      CREATE TRIGGER trim_value BEFORE INSERT ON samples FOR EACH ROW EXECUTE FUNCTION sample_trim();
      CREATE PROCEDURE add_sample(n int) LANGUAGE plpgsql AS $body$
      BEGIN INSERT INTO samples VALUES (n,-n); END;
      $body$;
      CALL add_sample(3);
      WITH RECURSIVE counter(n) AS (VALUES (1) UNION ALL SELECT n+1 FROM counter WHERE n<3)
      SELECT value, (SELECT SUM(n) FROM counter) FROM report_samples;
    `,
      options,
    );
    expect(response.results.at(-1)?.rows).toEqual([[3, "6"]]);
    const catalog = await readCatalog(db);
    expect(
      catalog.routines.find(({ name }) => name === "add_sample")?.kind,
    ).toBe("Procedure");
    expect(
      catalog.relations.find(({ name }) => name === "samples")?.triggers[0]
        .name,
    ).toBe("trim_value");
    expect(
      catalog.relations.find(({ name }) => name === "report_samples")?.kind,
    ).toBe("View");
  });
});
