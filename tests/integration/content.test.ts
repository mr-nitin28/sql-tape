import { expect, it } from "vitest";
import {
  challenges,
  classicInterviews,
  challengeFixtures,
  coreLessons,
  interviews,
  lessons,
  qaScenarios,
} from "../../src/content/library";
import { evaluate } from "../../src/content/evaluate";
import { openDatabase, valueOptions } from "../../src/engine/adapter";
import { datasets, seedFor } from "../../src/datasets/manifests";

it("runs each guided example and exercise answer against Company", async () => {
  const db = await openDatabase({ seed: seedFor("company", 2) });
  try {
    const options = await valueOptions(db);
    for (const lesson of coreLessons) {
      try {
        expect((await db.exec(lesson.example, options)).length).toBeGreaterThan(
          0,
        );
        expect((await db.exec(lesson.answer, options)).length).toBeGreaterThan(
          0,
        );
      } catch (error) {
        throw new Error(`Invalid lesson: ${lesson.title}`, { cause: error });
      }
    }
  } finally {
    await db.close();
  }
}, 20000);

for (const challenge of challenges.filter(
  (entry) => entry.kind === "write" && !entry.topic,
)) {
  it(`checks the reference for ${challenge.title} across its fixtures`, async () => {
    expect(await evaluate(challenge.id, challenge.reference)).toMatchObject({
      passed: true,
      checked: challengeFixtures(challenge).length,
    });
  }, 25000);
}

it("meets the curriculum targets with distinct, named entries", () => {
  expect(lessons).toHaveLength(230);
  expect(interviews).toHaveLength(600);
  expect(classicInterviews).toHaveLength(117);
  expect(qaScenarios).toHaveLength(30);
  expect(new Set(lessons.map((entry) => entry.title)).size).toBe(
    lessons.length,
  );
  expect(new Set(challenges.map((entry) => entry.id)).size).toBe(
    challenges.length,
  );
});

for (const dataset of datasets) {
  it(`validates applied lessons and all read-only answer variants for ${dataset.title}`, async () => {
    const references = challenges.filter(
      (entry) =>
        entry.datasetId === dataset.id && entry.kind === "read" && !entry.topic,
    );
    const fixtures = new Map<string, { version: number; fixture: string }>();
    for (const entry of references)
      for (const fixture of challengeFixtures(entry)) {
        fixtures.set(JSON.stringify([entry.datasetVersion, fixture]), {
          version: entry.datasetVersion,
          fixture,
        });
      }
    fixtures.set(JSON.stringify([dataset.version, ""]), {
      version: dataset.version,
      fixture: "",
    });
    for (const { version, fixture } of fixtures.values()) {
      const db = await openDatabase({
        seed: seedFor(dataset.id, version) + "\n" + fixture,
      });
      try {
        const options = await valueOptions(db);
        await db.exec("BEGIN READ ONLY");
        for (const entry of references.filter(
          (entry) =>
            entry.datasetVersion === version &&
            challengeFixtures(entry).includes(fixture),
        )) {
          try {
            const result = await db.query(entry.reference, [], options);
            expect(result.command).toBe("SELECT");
            expect(result.fields.length).toBeGreaterThan(0);
            expect(result.rows.length).toBeLessThanOrEqual(2000);
          } catch (error) {
            throw new Error(`Invalid reference: ${entry.id}`, { cause: error });
          }
        }
        if (!fixture && version === dataset.version) {
          for (const lesson of lessons.filter(
            (entry) => entry.dataset === dataset.id,
          )) {
            try {
              expect(
                (await db.query(lesson.example, [], options)).command,
              ).toBe("SELECT");
              expect((await db.query(lesson.answer, [], options)).command).toBe(
                "SELECT",
              );
            } catch (error) {
              throw new Error(`Invalid lesson: ${lesson.title}`, {
                cause: error,
              });
            }
          }
        }
        await db.exec("ROLLBACK");
      } finally {
        await db.close();
      }
    }
  }, 30000);
}

it("accepts an alternate solution across three fixtures", async () => {
  expect(
    await evaluate(
      "second-salary",
      "SELECT (SELECT DISTINCT salary FROM employees WHERE salary IS NOT NULL ORDER BY salary DESC OFFSET 1 LIMIT 1)",
    ),
  ).toMatchObject({ passed: true, checked: 3 });
}, 45000);

it("rejects a hardcoded answer when a fixture changes", async () => {
  expect(
    await evaluate("second-salary", "SELECT 65000::numeric"),
  ).toMatchObject({ passed: false, checked: 2 });
}, 35000);

it("rejects checking only for absent payments on partially paid and overpaid bills", async () => {
  expect(
    await evaluate(
      "reconcile-invoices",
      "SELECT id,amount FROM invoices i WHERE NOT EXISTS(SELECT 1 FROM payments p WHERE p.invoice_id=i.id AND status='captured') ORDER BY id",
    ),
  ).toMatchObject({ passed: false, checked: 2 });
}, 35000);

it("rejects mutation in read-only exercises and unintended writes", async () => {
  expect(
    await evaluate(
      "second-salary",
      "DELETE FROM salary_history RETURNING salary",
    ),
  ).toMatchObject({ passed: false });
  expect(
    await evaluate("raise", "UPDATE employees SET salary=salary+1000"),
  ).toMatchObject({ passed: false });
}, 35000);
