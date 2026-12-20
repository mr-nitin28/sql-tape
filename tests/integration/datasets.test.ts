import { expect, it } from "vitest";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  datasets,
  legacyDatasets,
  legacyChecksums,
  expansionFor,
  fixtureChecksums,
  seedFor,
} from "../../src/datasets/manifests";
import { openDatabase, execute, valueOptions } from "../../src/engine/adapter";
import { examplesFor } from "../../src/datasets/examples";
import { expansionCheck } from "../../src/datasets/expansion";
import { readCatalog } from "../../src/engine/catalog";
import { qualified } from "../../src/lib/sql";

const integrityChecks = {
  ecommerce: `SELECT
    (SELECT COUNT(*)::int FROM public.orders o WHERE o.id>=10001 AND
      (SELECT count(*) FROM order_items WHERE order_id=o.id)<>3) AS bad_baskets,
    (SELECT COUNT(*)::int FROM payments p WHERE p.id>=10001 AND p.amount<>(
       SELECT SUM(i.quantity * pr.price) FROM order_items i JOIN products pr ON pr.id=i.product_id WHERE i.order_id=p.order_id
    )) AS payment_differences,
    (SELECT COUNT(*)::int FROM returns r JOIN order_items i ON i.id=r.item_id
       LEFT JOIN shipments s ON s.order_id=i.order_id WHERE r.id>=10001 AND s.id IS NULL) AS unshipped_returns`,
  banking: `SELECT
    (SELECT COUNT(*)::int FROM accounts a WHERE a.id>=10001 AND a.balance IS DISTINCT FROM
      (SELECT SUM(amount) FROM transactions WHERE account_id=a.id)) AS unbalanced_accounts,
    (SELECT COUNT(*)::int FROM loans l WHERE id>=10001 AND principal<(SELECT SUM(amount) FROM repayments WHERE loan_id=l.id)) AS overpaid_loans`,
  education: `SELECT
     COUNT(*) FILTER (WHERE e.id IS NULL OR x.scheduled_on<s.admitted_on)::int AS invalid_results,
     COUNT(*) FILTER (WHERE r.marks IS NULL)::int AS pending,
     COUNT(*) FILTER (WHERE r.marks=0)::int AS zeros
     FROM results r JOIN exams x ON r.exam_id=x.id JOIN students s ON r.student_id=s.id
     LEFT JOIN enrollments e ON e.student_id=r.student_id AND x.course_id=e.course_id WHERE r.id>=10001`,
  healthcare: `WITH amounts AS (SELECT i.id,i.amount,SUM(p.amount) AS paid FROM invoices i LEFT JOIN payments p ON p.invoice_id=i.id WHERE i.id>=10001 GROUP BY i.id)
     SELECT COUNT(*) FILTER (WHERE paid IS NULL)::int AS unpaid,COUNT(*) FILTER (WHERE paid<amount)::int AS partial,
     COUNT(*) FILTER (WHERE paid=amount)::int AS settled FROM amounts`,
  "software-qa": `SELECT COUNT(*) FILTER (WHERE c.project_id<>v.project_id)::int AS wrong_project,
    COUNT(*) FILTER (WHERE d.id IS NOT NULL AND r.passed)::int AS incorrect_defects,
    COUNT(*) FILTER (WHERE d.id IS NULL AND NOT r.passed)::int AS untriaged
    FROM test_results r JOIN test_cases c ON c.id=r.case_id JOIN test_runs t ON t.id=r.run_id
    JOIN builds b ON b.id=t.build_id JOIN releases v ON v.id=b.release_id
    LEFT JOIN defects d ON d.result_id=r.id WHERE r.id>=10001`,
} as const;
const expectedIntegrity = {
  ecommerce: { bad_baskets: 0, payment_differences: 0, unshipped_returns: 0 },
  banking: { unbalanced_accounts: 0, overpaid_loans: 0 },
  education: { invalid_results: 0, pending: 66, zeros: 11 },
  healthcare: { unpaid: 84, partial: 84, settled: 252 },
  "software-qa": { wrong_project: 0, incorrect_defects: 0, untriaged: 64 },
} as const;

for (const fixture of [...datasets, ...legacyDatasets]) {
  it(`validates ${fixture.title} v${fixture.version} counts and foreign keys`, async () => {
    const seed = seedFor(fixture.id, fixture.version).replaceAll("\r\n", "\n");
    expect(createHash("sha256").update(seed).digest("hex")).toBe(
      fixture.version === 1
        ? legacyChecksums[fixture.id]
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
      const check = await expansionCheck(fixture.id, catalog);
      if (fixture.id !== "company") {
        expect(check).toBeDefined();
        expect((await db.query(check!.sql, check!.params)).rows).toEqual([
          { compatible: fixture.version === 1 },
        ]);
      }
      if (fixture.id === "subscriptions") {
        const expanded = fixture.version === 2;
        expect(
          Object.values(fixture.counts).reduce<number>((sum, n) => sum + n, 0),
        ).toBe(expanded ? 5071 : 966);
        expect(
          catalog.foreignKeys
            .map(
              (key) =>
                key.source + "." + key.sourceColumns[0] + "->" + key.target,
            )
            .sort(),
        ).toEqual([
          "invoices.subscription_id->subscriptions",
          "payments.invoice_id->invoices",
          "subscriptions.customer_id->customers",
          "subscriptions.plan_id->plans",
        ]);
        const windows = await db.query(`
          SELECT COUNT(*) FILTER (WHERE s.started_on < c.signed_up)::int AS early_starts,
                 COUNT(*) FILTER (WHERE s.ended_on = s.started_on + INTERVAL '2 months')::int AS cancelled,
                 COUNT(*) FILTER (WHERE s.ended_on IS NULL)::int AS still_open,
                 COUNT(*) FILTER (WHERE (SELECT COUNT(*) FROM invoices i WHERE i.subscription_id=s.id)
                  <> CASE WHEN s.ended_on IS NULL THEN CASE WHEN s.id>=10001 THEN 6 ELSE 4 END
                    WHEN s.ended_on = s.started_on + INTERVAL '2 months' THEN 2 ELSE 4 END)::int AS bad_periods
          FROM subscriptions s JOIN customers c ON s.customer_id=c.id`);
        expect(windows.rows).toEqual([
          {
            early_starts: 0,
            cancelled: expanded ? 46 : 16,
            still_open: expanded ? 320 : 80,
            bad_periods: 0,
          },
        ]);
        const info = await db.query(`
          WITH paid AS (
            SELECT invoice_id, SUM(amount) FILTER (WHERE status='captured') AS total,
                   COUNT(*) FILTER (WHERE status='captured') AS captures,
                   MIN(attempted_on) FILTER (WHERE status='failed') AS first_failure,
                   MIN(attempted_on) FILTER (WHERE status='captured') AS first_capture,
                   MIN(attempted_on) AS first_attempt
            FROM payments GROUP BY invoice_id
          )
          SELECT COUNT(*) FILTER (WHERE i.issued_on<s.started_on OR i.issued_on>=s.ended_on OR p.first_attempt<i.issued_on)::int AS invalid_dates,
                 COUNT(*) FILTER (WHERE p.total<>i.amount OR i.amount<>plan.monthly_price)::int AS mismatches,
                 COUNT(*) FILTER (WHERE p.total IS NULL)::int AS unpaid,
                 COUNT(*) FILTER (WHERE p.invoice_id IS NULL)::int AS no_attempt,
                 COUNT(*) FILTER (WHERE p.captures=0 AND p.first_failure IS NOT NULL)::int AS failed_only,
                 COUNT(*) FILTER (WHERE p.first_failure<p.first_capture)::int AS recovered,
                 COUNT(*) FILTER (WHERE p.captures=2)::int AS split
          FROM invoices i JOIN subscriptions s ON i.subscription_id=s.id
          JOIN plans plan ON plan.id=s.plan_id
          LEFT JOIN paid p ON i.id=p.invoice_id`);
        expect(info.rows).toEqual([
          {
            invalid_dates: 0,
            mismatches: 0,
            unpaid: expanded ? 194 : 32,
            no_attempt: expanded ? 150 : 28,
            failed_only: expanded ? 44 : 4,
            recovered: expanded ? 208 : 46,
            split: expanded ? 187 : 25,
          },
        ]);
      }
      if (
        fixture.version === 2 &&
        fixture.id !== "company" &&
        fixture.id !== "subscriptions"
      ) {
        expect((await db.query(integrityChecks[fixture.id])).rows).toEqual([
          expectedIntegrity[fixture.id],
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
      const expansion = expansionFor(fixture.id, fixture.version);
      if (expansion) {
        const original = new Map<string, unknown[]>();
        for (const name of Object.keys(fixture.counts)) {
          original.set(
            name,
            (
              await db.query(
                `SELECT * FROM ${qualified("public", name)} ORDER BY id`,
              )
            ).rows,
          );
        }
        await db.exec(expansion.sql);
        for (const [name, n] of Object.entries(expansion.counts)) {
          const table = qualified("public", name);
          expect(
            (
              await db.query(
                `SELECT * FROM ${table} WHERE id<10001 ORDER BY id`,
              )
            ).rows,
          ).toEqual(original.get(name));
          expect(
            (
              await db.query(
                `SELECT COUNT(*)::int AS rows FROM ${table} WHERE id BETWEEN 10001 AND 19999`,
              )
            ).rows,
          ).toEqual([{ rows: n - original.get(name)!.length }]);
        }
        expect((await db.query(check!.sql, check!.params)).rows).toEqual([
          { compatible: false },
        ]);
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
  const db = await openDatabase({ seed: seedFor("subscriptions", 2) });
  try {
    const options = await valueOptions(db);
    expect((await execute(db, scripts[0], options)).results[0].rows).toEqual([
      ["1972", "1778", "194", "187", "208"],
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
