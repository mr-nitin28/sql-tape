import { expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  datasets,
  companyV1,
  fixtureChecksums,
  seedFor,
} from "../../src/datasets/manifests";
import { openDatabase, execute, valueOptions } from "../../src/engine/adapter";
import { examplesFor } from "../../src/datasets/examples";
import { readCatalog } from "../../src/engine/catalog";
import { qualified } from "../../src/lib/sql";

for (const fixture of [...datasets, companyV1]) {
  it(`validates ${fixture.title} v${fixture.version} counts and foreign keys`, async () => {
    const seed = seedFor(fixture.id, fixture.version).replaceAll("\r\n", "\n");
    expect(createHash("sha256").update(seed).digest("hex")).toBe(
      fixture === companyV1
        ? "11d88b21761cef90ae8df5c94c73be4f667c21a544fab52d8863baaaa8635ec7"
        : fixtureChecksums[fixture.id],
    );
    const db = await openDatabase({ seed });
    try {
      const catalog = await readCatalog(db);
      expect(catalog.relations.map(({ name }) => name)).toEqual(
        Object.keys(fixture.counts).sort(),
      );
      for (const [table, count] of Object.entries(fixture.counts)) {
        expect(
          (
            await db.query(
              `SELECT COUNT(*)::int AS count FROM ${qualified("public", table)}`,
            )
          ).rows,
        ).toEqual([{ count }]);
      }
      expect(catalog.foreignKeys.length).toBeGreaterThan(0);
      const constraints = await db.query(
        "SELECT conname FROM pg_constraint WHERE contype = 'f' AND NOT convalidated",
      );
      expect(constraints.rows).toEqual([]);
      if (fixture.id === "subscriptions") {
        const info = await db.query(`
          WITH paid AS (
            SELECT invoice_id, SUM(amount) AS total FROM payments
            WHERE status='captured' GROUP BY invoice_id
          )
          SELECT COUNT(*) FILTER (WHERE i.issued_on<s.started_on OR i.issued_on>=s.ended_on)::int AS invalid_dates,
                 COUNT(*) FILTER (WHERE p.total<>i.amount)::int AS mismatches,
                 COUNT(*) FILTER (WHERE p.total IS NULL)::int AS unpaid
          FROM invoices i JOIN subscriptions s ON i.subscription_id=s.id
          LEFT JOIN paid p ON i.id=p.invoice_id`);
        expect(info.rows).toEqual([
          { invalid_dates: 0, mismatches: 0, unpaid: 32 },
        ]);
      }
      const options = await valueOptions(db);
      for (const example of examplesFor(fixture.id, fixture.version)) {
        const { results } = await execute(db, example.sql, options);
        expect(results, example.title).toHaveLength(1);
        expect(results[0], example.title).toMatchObject({
          command: "SELECT",
          rowCount: example.rows,
          truncated: false,
        });
        expect(results[0].rows[0], example.title).toEqual(example.first);
      }
      if (fixture.id === "company") {
        expect(
          (
            await db.query(
              "SELECT MAX(salary)::text AS salary FROM employees WHERE salary < (SELECT MAX(salary) FROM employees)",
            )
          ).rows,
        ).toEqual([{ salary: "65000.00" }]);
      }
    } finally {
      await db.close();
    }
  }, 20000);
}

it("runs the blank workspace examples without any user tables", async () => {
  const db = await openDatabase();
  try {
    const options = await valueOptions(db);
    for (const example of examplesFor("empty", 1)) {
      const { results } = await execute(db, example.sql, options);
      expect(results[0].rowCount).toBe(example.rows);
      expect(results[0].rows[0]).toEqual(example.first);
    }
  } finally {
    await db.close();
  }
}, 20000);

it("checks the exact billing walkthrough against PostgreSQL, including rollback", async () => {
  const guide = readFileSync("docs/QUICKSTART.md", "utf8");
  const scripts = Array.from(
    guide.matchAll(/```sql\r?\n([\s\S]*?)```/g),
    (m) => m[1],
  );
  expect(scripts).toHaveLength(2);
  const db = await openDatabase({ seed: seedFor("subscriptions", 1) });
  try {
    const options = await valueOptions(db);
    expect((await execute(db, scripts[0], options)).results[0].rows).toEqual([
      ["352", "320", "32", "25", "46"],
    ]);
    expect(
      (await execute(db, scripts[1], options)).results.map(
        (entry) => entry.rows,
      ),
    ).toEqual([[], [["13.50"]], [], [["12.50"]]]);
  } finally {
    await db.close();
  }
}, 20000);
