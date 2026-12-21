import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { challengeFixtures, interviews } from "../../src/content/library";
import { evaluate, previewAnswer } from "../../src/content/evaluate";
import { seedFor } from "../../src/datasets/manifests";
import { openDatabase, valueOptions } from "../../src/engine/adapter";

const digests = {
  subscriptions:
    "5c9e235c59e2bed603dbdc6f6441565ec4eea7e305696409e2e2a5d12cd9f1f7",
  ecommerce: "857b8ee09ecb4954a701a5169a5f1a955a3ead2e673d3dd7ef645f928c20cd54",
  banking: "fd05ab82d212dd305acb080b65eb13a6efa8a3f89cf2245fa92996ef07413ebf",
  education: "664c605f2f74ea6a4b926ce3d006e3526154311941d2c10d77934734901736fb",
  healthcare:
    "7a5e495797d8cb7311e5d43dd82d21885884713a84f1d9f6079255282804cdc3",
  "software-qa":
    "128e166ed29745ae4a51c802ac65b1ddca54ded3663b00342e39b4dcf5dfc0ab",
};

for (const lab of Object.keys(digests) as (keyof typeof digests)[]) {
  it(`checks every ${lab} interview output on original and alternate data`, async () => {
    const tasks = interviews.filter((item) => item.datasetId === lab);
    expect(tasks).toHaveLength(100);
    expect(new Set(tasks.map((t) => t.title)).size).toBe(100);
    expect(new Set(tasks.map((t) => t.reference)).size).toBe(100);
    const variants = challengeFixtures(tasks[0]);
    expect(variants).toHaveLength(2);
    const db = await openDatabase({ seed: seedFor(lab, 2) });
    const digest = createHash("sha256");
    const seen = new Map<string, string>();
    const issues: string[] = [];
    try {
      const options = await valueOptions(db);
      for (const [i, fixture] of variants.entries()) {
        if (fixture) await db.exec(fixture);
        for (const task of tasks) {
          expect(task.datasetVersion).toBe(2);
          expect(task.difficulty).toBe("medium");
          expect(challengeFixtures(task)).toEqual(variants);
          for (const field of [
            task.prompt,
            task.hint,
            task.explanation,
            task.topic,
          ])
            expect(field?.trim()).toBeTruthy();
          try {
            const output = await previewAnswer(db, options, task.id);
            if (
              output.truncated ||
              !output.columns.length ||
              !output.rows.length
            )
              issues.push(`${i} ${task.id} returned ${output.rowCount} rows`);
            const rows = output.rows.map((row) => JSON.stringify(row));
            if (!task.ordered) rows.sort();
            const shape = JSON.stringify([output.columns, rows]);
            digest.update(task.id).update(shape);
            if (i && shape === seen.get(task.id))
              issues.push("unchanged " + task.id);
            seen.set(task.id, shape);
          } catch (error) {
            issues.push(task.id + " " + String(error));
          }
        }
      }
    } finally {
      await db.close();
    }
    const hash = digest.digest("hex");

    expect(issues).toEqual([]);
    expect(hash).toBe(digests[lab]);
  }, 60000);
}
it("validates returned columns and preserves independent practice data", async () => {
  const task = interviews.find(
    (t) => t.datasetId === "banking" && t.kind === "write",
  )!;
  expect(await evaluate(task.id, task.reference)).toMatchObject({
    passed: true,
    checked: 2,
  });
  expect(
    await evaluate(task.id, task.reference.split("RETURNING")[0]),
  ).toMatchObject({ passed: false, checked: 1 });
}, 60000);
