import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type {
  Operation,
  Response as WorkerResponse,
} from "../../src/engine/protocol";
import { readFile } from "node:fs/promises";

async function ready(page: Page) {
  await expect(page.locator(".status-state")).toHaveText("Ready");
}

async function setup(page: Page) {
  const exceptions: string[] = [];
  page.on("pageerror", (error) => exceptions.push(error.message));
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "SQL Workbench", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("table", { name: "Query result" })).toContainText(
    "Priya",
  );
  await ready(page);
  expect(exceptions).toEqual([]);
}

async function workspace(page: Page, name: string) {
  await page.getByRole("button", { name: "New workspace" }).click();
  await page.getByLabel("Workspace name").fill(name);
  await page.getByRole("button", { name: "Create workspace" }).click();
  await ready(page);
  await expect(
    page.getByRole("button", { name: /^Active workspace/ }),
  ).toHaveText(name);
}

async function currentWorkspaceId(page: Page) {
  return (await page
    .getByRole("button", { name: /^Active workspace/ })
    .getAttribute("data-workspace-id"))!;
}

async function selectWorkspaceById(page: Page, id: string) {
  await page.getByRole("button", { name: /^Active workspace/ }).click();
  await page.locator(`.workspace-popover [data-workspace-id="${id}"]`).click();
}

async function selectDatasetFromMenu(page: Page, label: string) {
  await page.getByRole("button", { name: /^Active workspace/ }).click();
  await page
    .locator(".workspace-popover .dataset-option")
    .filter({ hasText: label })
    .click();
}

async function enterSql(page: Page, sql: string) {
  await page.getByLabel("SQL file for editor").setInputFiles({
    name: "query.sql",
    mimeType: "text/plain",
    buffer: Buffer.from(sql),
  });
  await expect(
    page.getByRole("button", { name: "query.sql", exact: true }).last(),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("sql-editor")).toContainText(
    sql.trim().split(/\s+/)[0],
  );
}

function editorModifier(page: Page) {
  return page.evaluate(() =>
    /Macintosh|iPad|iPhone/.test(navigator.userAgent) ? "Meta" : "Control",
  );
}

async function run(page: Page, sql: string, shortcut = false) {
  await enterSql(page, sql);
  if (shortcut) {
    await page
      .getByRole("textbox", { name: "SQL editor", exact: true })
      .press(`${await editorModifier(page)}+Enter`);
  } else {
    await page.getByRole("button", { name: "Run query", exact: true }).click();
  }
  await ready(page);
}

test("golden path: real SQL, rollback, SQLSTATE, persistence, workspace isolation and reset", async ({
  page,
}) => {
  test.setTimeout(150000);
  await setup(page);
  await workspace(page, "Golden path");
  await run(
    page,
    `CREATE TABLE students (id integer PRIMARY KEY, name text NOT NULL, marks integer CHECK (marks BETWEEN 0 AND 100));
INSERT INTO students VALUES (1,'Asha',80),(2,'Ravi',60);
ALTER TABLE students ADD COLUMN city text DEFAULT 'Agra';
UPDATE students SET marks = 90 WHERE id = 1;
SELECT * FROM students ORDER BY id;`,
  );
  const result = page.getByRole("table", { name: "Query result" });
  await expect(
    result.getByRole("row").filter({ hasText: "Asha" }),
  ).toContainText("90Agra");
  await expect(
    result.getByRole("row").filter({ hasText: "Ravi" }),
  ).toContainText("60Agra");
  await expect(
    page.getByRole("button", { name: "Inspect public.students" }),
  ).toBeVisible();
  await run(page, "BEGIN;");
  await expect(
    page.getByText("Transaction open", { exact: true }),
  ).toBeVisible();
  await run(page, "DELETE FROM students WHERE id=2;");
  await run(page, "ROLLBACK;");
  await run(page, "SELECT COUNT(*) AS n FROM students;", true);
  await expect(
    result.getByRole("cell", { name: "2", exact: true }),
  ).toBeVisible();
  await run(page, "INSERT INTO students VALUES (1,'Again',50);");
  await expect(
    page.getByText("SQLSTATE 23505", { exact: true }).first(),
  ).toBeVisible();
  await run(page, "ALTER TABLE students RENAME TO roster;");
  await expect(
    page.getByRole("button", { name: "Inspect public.roster" }),
  ).toBeVisible();
  await page.reload();
  await ready(page);
  await expect(
    page.getByRole("button", { name: "Inspect public.roster" }),
  ).toBeVisible();
  await run(page, "SELECT name FROM roster ORDER BY id;");
  await expect(result.getByText("Ravi", { exact: true })).toBeVisible();
  const original = await currentWorkspaceId(page);
  await workspace(page, "Separate");
  await expect(
    page.getByRole("button", { name: "Inspect public.roster" }),
  ).toHaveCount(0);
  await selectWorkspaceById(page, original);
  await ready(page);
  await expect(
    page.getByRole("button", { name: "Inspect public.roster" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Workspace settings" }).click();
  await page.getByRole("button", { name: "Reset workspace" }).click();
  await page.getByRole("button", { name: "Reset workspace" }).last().click();
  await expect(
    page.getByText("Workspace reset.", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await expect(
    page.getByRole("button", { name: "Inspect public.roster" }),
  ).toHaveCount(0);
});

test("another tab cannot open a second writer", async ({ page, context }) => {
  await setup(page);
  await enterSql(page, "SELECT 'writer draft';");
  const other = await context.newPage();
  await other.goto("/");
  await expect(
    other.getByText(/workspace is open in another browser tab/),
  ).toBeVisible();
  await expect(
    other.getByRole("button", { name: "Run query", exact: true }),
  ).toBeDisabled();
  await expect(
    other.getByRole("button", { name: "New query tab" }),
  ).toBeDisabled();
  await expect(other.getByTestId("sql-editor")).not.toContainText("writer");
  await page.close();
  await other.getByRole("button", { name: "Reopen" }).click();
  await ready(other);
  await expect(other.getByTestId("sql-editor")).toContainText("writer");
});

test("designer and CSV imports apply atomically and snapshots restore exact data", async ({
  page,
}) => {
  await setup(page);
  await workspace(page, "Database tools");
  await page.getByRole("button", { name: "New table" }).click();
  await page.getByLabel("Table name").fill('Quoted "notes"');
  await page.getByLabel("Column 2 name").fill("body");
  await expect(
    page.getByText(/CREATE TABLE "public"\."Quoted ""notes"""/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Apply SQL" }).click();
  const inspect = page.getByRole("button", {
    name: 'Inspect public.Quoted "notes"',
  });
  await inspect.click();
  await page.getByRole("button", { name: "Import CSV", exact: true }).click();
  const input = page.getByLabel("CSV file");
  await input.setInputFiles({
    name: "invalid.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("id,body\n1,valid\nwrong,invalid\n"),
  });
  await page.getByRole("button", { name: "Import 2 rows" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "CSV row 3",
  );
  await page.getByRole("button", { name: "Rows", exact: true }).click();
  await expect(page.getByText("The query returned no rows.")).toBeVisible();
  await page.getByRole("button", { name: "Import CSV", exact: true }).click();
  await input.setInputFiles({
    name: "valid.csv",
    mimeType: "text/csv",
    buffer: Buffer.from('id,body\n1,"hello, world"\n2,=1+2\n'),
  });
  await page.getByRole("button", { name: "Import 2 rows" }).click();
  await expect(page.getByText("2 rows imported.")).toBeVisible();
  await page.getByRole("button", { name: "Edit row 1", exact: true }).click();
  await page
    .getByRole("combobox", { name: "body text", exact: true })
    .selectOption("value");
  await page.getByLabel("body value").fill("edited");
  await page.getByRole("button", { name: "Save row" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Row saved." }),
  ).toBeVisible();
  await expect(
    page.getByRole("cell", { name: "edited", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Workspace settings" }).click();
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download snapshot" }).click();
  const backup = await downloadEvent;
  const snapshot = await readFile((await backup.path())!);
  await expect(page.getByText("Snapshot downloaded.")).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await run(page, 'DROP TABLE "Quoted ""notes""";');
  await expect(inspect).toHaveCount(0);
  await page.getByRole("button", { name: "Workspace settings" }).click();
  await page.getByRole("button", { name: "Restore snapshot" }).click();
  await page.getByLabel("Snapshot file").setInputFiles({
    name: "restore.sql-lab",
    mimeType: "application/octet-stream",
    buffer: snapshot,
  });
  await page.getByRole("button", { name: "Restore snapshot" }).last().click();
  await expect(page.getByText("Snapshot restored.")).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await run(page, 'SELECT body FROM "Quoted ""notes""" ORDER BY id;');
  await expect(
    page.getByRole("cell", { name: "edited", exact: true }),
  ).toBeVisible();
  await page.getByText("Export CSV", { exact: true }).click();
  const csvEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Spreadsheet-safe CSV" }).click();
  expect(await readFile((await (await csvEvent).path())!, "utf8")).toContain(
    "'=1+2",
  );
  await inspect.click();
  const sqlEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Data SQL" }).click();
  const script = await readFile((await (await sqlEvent).path())!);
  await page.getByRole("button", { name: "Close dialog" }).click();
  await run(page, 'TRUNCATE "Quoted ""notes""";');
  await page.getByRole("button", { name: "Workspace settings" }).click();
  await page.getByRole("button", { name: "Import SQL script" }).click();
  await page.getByLabel("PostgreSQL script").setInputFiles({
    name: "notes.sql",
    mimeType: "text/plain",
    buffer: script,
  });
  await page.getByRole("button", { name: "Run SQL file" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await run(page, 'SELECT body FROM "Quoted ""notes""" ORDER BY id;');
  await expect(
    page.getByRole("cell", { name: "edited", exact: true }),
  ).toBeVisible();
});

test("grader checks alternate answers in an isolated worker and tracks progress", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("button", { name: "Interviews", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Collection", exact: true })
    .selectOption("classic");
  await page
    .getByLabel("Your SQL")
    .fill(
      "SELECT (SELECT DISTINCT salary FROM employees WHERE salary IS NOT NULL ORDER BY salary DESC OFFSET 1 LIMIT 1)",
    );
  await page.getByRole("button", { name: "Check answer" }).click();
  await expect(page.getByText("Passed all 3 fixtures.")).toBeVisible({
    timeout: 30000,
  });
  await page.getByLabel("Your SQL").fill("SELECT 1");
  await expect(page.getByText("Passed all 3 fixtures.")).toHaveCount(0);
  await page.reload();
  await ready(page);
  await page.getByRole("button", { name: "Interviews", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Collection", exact: true })
    .selectOption("classic");
  await expect(
    page
      .getByRole("button", { name: /Second-highest salary/ })
      .getByLabel("Completed"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Start assessment" }).click();
  await expect(
    page.getByText("Assessment in progress", { exact: true }),
  ).toBeVisible();
  await page.clock.setFixedTime(new Date(Date.now() + 16 * 60 * 1000));
  await expect(
    page.getByText("Assessment results", { exact: true }),
  ).toBeVisible();
  await expect(page.getByText(/0\/10 correct overall/)).toBeVisible();
});

test("medium interviews cover six datasets with live schema, output and independent drafts", async ({
  page,
}) => {
  test.setTimeout(165000);
  await setup(page);
  await page.setViewportSize({ width: 1680, height: 940 });
  await page.getByRole("button", { name: "Interviews", exact: true }).click();
  const practice = page.locator(".interviews-page");
  await expect(practice.locator(".progress-summary")).toContainText(
    "0 of 600 complete",
  );
  expect((await practice.boundingBox())!.width).toBeGreaterThan(1600);
  const output = page.getByRole("table", { name: "Expected output" });
  await expect(output).toContainText("12.50", { timeout: 30000 });
  await page.getByRole("button", { name: "Next output page" }).click();
  await expect(page.locator(".preview-pages")).toContainText("11–20 of 194");
  const dataset = page.getByRole("combobox", { name: "Dataset", exact: true });
  for (const [lab, table] of [
    ["subscriptions", "invoices"],
    ["ecommerce", "products"],
    ["education", "exams"],
    ["healthcare", "patients"],
    ["software-qa", "test_results"],
    ["banking", "accounts"],
  ]) {
    await dataset.selectOption(lab);
    await expect(practice.locator(".progress-summary")).toContainText(
      "0 of 100 complete",
    );
    await expect(output).toBeVisible({ timeout: 30000 });
    await expect(practice.locator(".lesson-list button")).toHaveCount(100);
    await expect(
      practice.locator(".meta-badge").filter({ hasText: "Medium" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Schema", exact: true }).click();
    const summary = page
      .locator(".practice-schema summary")
      .filter({ hasText: table })
      .first();
    await summary.click();
    await expect(page.locator(".practice-schema details[open]")).toContainText(
      "integer",
    );
    await page.getByRole("button", { name: "Expected output" }).click();
    await expect(page.getByLabel("Your SQL")).toHaveValue("");
    await page.getByLabel("Your SQL").fill("-- " + lab);
  }
  await dataset.selectOption("subscriptions");
  await expect(page.getByLabel("Your SQL")).toHaveValue("-- subscriptions");
  await page
    .getByRole("combobox", { name: "Topic", exact: true })
    .selectOption("Windows");
  await expect(practice.locator(".lesson-list button")).toHaveCount(10);
  await page.getByRole("button", { name: "Start assessment" }).click();
  await expect(practice.locator(".lesson-list button")).toHaveCount(10);
  await expect(practice.locator(".lesson-list")).not.toContainText("Banking");
  for (const label of ["Show solution", "Hint", "Expected output"]) {
    await expect(
      page.getByRole("button", { name: label, exact: true }),
    ).toHaveCount(0);
  }
  await page.getByRole("button", { name: "Submit assessment" }).click();
  await expect(
    page.getByText("Assessment results", { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("Your SQL")).toHaveValue("-- subscriptions");
});

test("medium interviews check a write and roll back the preview without changing the workspace", async ({
  page,
}) => {
  test.setTimeout(135000);
  await setup(page);
  await selectDatasetFromMenu(page, "subscriptions");
  await ready(page);
  await page.getByRole("button", { name: "Interviews", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Topic", exact: true })
    .selectOption("Data changes");
  await expect(page.locator(".lesson-list button")).toHaveCount(4);
  const expected = page.getByRole("table", { name: "Expected output" });
  await expect(expected).toContainText("13.13", { timeout: 30000 });
  await page.getByRole("button", { name: "Hint", exact: true }).click();
  await expect(page.locator(".hint-inline")).toContainText("scalar subquery");
  await page.getByRole("button", { name: "Show solution" }).click();
  await expect(
    page.getByRole("heading", { name: "How it works" }),
  ).toBeVisible();
  const sql = await page.locator(".solution code").innerText();
  await page.getByLabel("Your SQL").fill(sql);
  await page.getByRole("button", { name: "Check answer" }).click();
  await expect(page.getByText("Passed all 2 fixtures.")).toBeVisible({
    timeout: 50000,
  });
  await expect(page.getByRole("table", { name: "Your output" })).toContainText(
    "13.13",
  );
  await expect(page.locator(".progress-summary")).toContainText(
    "1 of 4 complete",
  );
  await page.getByRole("button", { name: "Next challenge" }).click();
  await page.getByRole("button", { name: "Previous challenge" }).click();
  await expect(expected).toContainText("13.13");
  await page.getByRole("button", { name: "Workbench", exact: true }).click();
  await run(page, "SELECT monthly_price FROM plans WHERE id=1;");
  await expect(
    page.getByRole("cell", { name: "12.50", exact: true }),
  ).toBeVisible();
});

test("medium interviews compare query results and fit mobile screens", async ({
  page,
}) => {
  test.setTimeout(150000);
  await setup(page);
  await page.getByRole("button", { name: "Interviews", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Dataset", exact: true })
    .selectOption("subscriptions");
  await page.getByLabel("Your SQL").fill("SELECT 1 AS wrong;");
  await page.getByRole("button", { name: "Check answer" }).click();
  await expect(page.locator(".lesson-content .error-inline")).toContainText(
    "Expected 3",
    { timeout: 50000 },
  );
  await expect(page.getByRole("table", { name: "Your output" })).toContainText(
    "wrong",
  );
  await page
    .getByRole("button", { name: "Expected output", exact: true })
    .click();
  await expect(
    page.getByRole("table", { name: "Expected output" }),
  ).toContainText("balance");
  await page.getByRole("button", { name: "Show solution" }).click();
  await page
    .getByLabel("Your SQL")
    .fill(await page.locator(".solution code").innerText());
  await page.getByLabel("Your SQL").press("Control+Enter");
  await expect(page.getByText("Passed all 2 fixtures.")).toBeVisible({
    timeout: 50000,
  });
  for (const width of [320, 390, 768, 1280, 1728]) {
    await page.setViewportSize({ width, height: 800 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
  }
  for (const theme of ["light", "dark"]) {
    if (theme === "dark")
      await page.getByRole("button", { name: "Switch to dark theme" }).click();
    const audit = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(audit.violations.map((v) => [v.id, v.nodes[0].target])).toEqual([]);
  }
});

test("built app reloads offline after its local assets are cached", async ({
  page,
  context,
}) => {
  await setup(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  await page.reload();
  await ready(page);
  await run(page, "SELECT name FROM employees WHERE emp_id=101;");
  await expect(
    page.getByRole("cell", { name: "Priya", exact: true }),
  ).toBeVisible();
});

test("workbench and modal pass the WCAG 2.1 A/AA axe rules", async ({
  page,
}) => {
  await setup(page);
  const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
  const result = await new AxeBuilder({ page }).withTags(tags).analyze();
  expect(
    result.violations.map(({ id, nodes }) => ({
      id,
      details: nodes.map((node) => ({
        target: node.target,
        failure: node.failureSummary,
      })),
    })),
  ).toEqual([]);
  await page.getByRole("button", { name: /^Active workspace/ }).click();
  const menu = await new AxeBuilder({ page }).withTags(tags).analyze();
  expect(menu.violations.map(({ id }) => id)).toEqual([]);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "New workspace" }).click();
  const dialog = await new AxeBuilder({ page }).withTags(tags).analyze();
  expect(dialog.violations.map(({ id }) => id)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const editorInput = page.getByRole("textbox", {
    name: "SQL editor",
    exact: true,
  });
  await editorInput.focus();
  await editorInput.press(
    (await editorModifier(page)) === "Meta" ? "Control+Shift+m" : "Control+m",
  );
  await page.keyboard.press("Tab");
  await expect(editorInput).not.toBeFocused();
  await page.getByRole("button", { name: "Switch to dark theme" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const dark = await new AxeBuilder({ page }).withTags(tags).analyze();
  expect(
    dark.violations.map(({ id, nodes }) => ({
      id,
      targets: nodes.map((node) => node.target),
    })),
  ).toEqual([]);
});

test("expanded panels restore the split for new results and history drafts", async ({
  page,
}) => {
  await setup(page);
  const editor = page.getByRole("region", { name: "Query editor" });
  const output = page.getByRole("region", { name: "Query output" });
  const expandResults = page.getByRole("button", { name: "Expand results" });
  await expect(
    page.getByRole("button", { name: "Columns of employees", exact: true }),
  ).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("button", { name: "Expand editor" }).click();
  await expect(output).toBeHidden();
  await run(page, "SELECT 2749 AS example;");
  await expect(output.getByRole("cell", { name: "2749" })).toBeVisible();
  await expandResults.click();
  await expect(editor).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(editor).toBeVisible();
  await expandResults.click();
  await page.getByRole("button", { name: "History", exact: true }).click();
  await page
    .locator(".history-list button")
    .filter({ hasText: "2749" })
    .first()
    .click();
  await expect(editor).toBeVisible();
  await expect(page.getByTestId("sql-editor")).toContainText("2749");
});

test("Learn and QA Lab use the full page width and stack on phones", async ({
  page,
}) => {
  await setup(page);
  for (const section of ["Learn", "QA Lab"]) {
    await page.setViewportSize({ width: 1920, height: 960 });
    await page.getByRole("button", { name: section, exact: true }).click();
    const content = page.locator(".lesson-content");
    await expect(content).toBeVisible();
    const area = content
      .locator(section === "Learn" ? ".sql-code-frame" : "textarea")
      .first();
    await expect(area).toBeVisible();
    await page
      .getByRole("button", {
        name: section === "Learn" ? "Show answer" : "Show solution",
      })
      .click();
    for (const width of [1920, 1440, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      const sidebar = (await page.locator(".lesson-index").boundingBox())!;
      const article = (await content.boundingBox())!;
      const viewport = await page.evaluate(() => ({
        width: document.documentElement.clientWidth,
        scroll: document.documentElement.scrollWidth,
      }));
      expect(viewport.scroll).toBe(viewport.width);
      expect(sidebar.x).toBeLessThanOrEqual(40);
      expect(viewport.width - article.x - article.width).toBeCloseTo(
        sidebar.x,
        0,
      );
      expect((await area.boundingBox())!.width).toBeGreaterThan(
        article.width - 70,
      );
      if (width <= 760) {
        expect(article.x).toBeCloseTo(sidebar.x, 0);
        expect(article.y).toBeGreaterThan(sidebar.y + sidebar.height);
      } else {
        expect(article.x).toBeGreaterThan(sidebar.x + sidebar.width);
        expect(article.y).toBeCloseTo(sidebar.y, 0);
      }
    }
  }
});

test("practice navigation keeps each draft while browsing the same section", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("button", { name: "Learn", exact: true }).click();
  await page.getByRole("button", { name: "Next lesson" }).click();
  await expect(page.locator(".lesson-position")).toContainText("Lesson 2 of");
  await page.setViewportSize({ width: 390, height: 844 });
  const browse = page.getByRole("button", { name: "Browse lessons" });
  await browse.click();
  await page.getByRole("button", { name: /First SELECT/ }).click();
  await expect(browse).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator(".lesson-position")).toContainText("Lesson 1 of");
  await page.getByRole("button", { name: "Interviews", exact: true }).click();
  const challenges = page.getByRole("button", { name: "Browse challenges" });
  await challenges.click();
  const search = page.getByLabel("Search practice titles");
  await search.fill("no question has this title");
  await expect(page.getByText("No entries match this filter.")).toBeVisible();
  await search.clear();
  await challenges.click();
  const input = page.getByLabel("Your SQL");
  await input.fill("SELECT 101;");
  await page.getByRole("button", { name: "Next challenge" }).click();
  await expect(input).toHaveValue("");
  await input.fill("SELECT 102;");
  await page.getByRole("button", { name: "Previous challenge" }).click();
  await expect(input).toHaveValue("SELECT 101;");
  await page.getByRole("button", { name: "Start assessment" }).click();
  await expect(input).toHaveValue("");
});

test("mobile layout keeps the editor and explorer within the viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  await page.getByRole("button", { name: "Toggle schema explorer" }).click();
  await expect(
    page.getByRole("button", { name: "Inspect public.employees" }),
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("complementary", { name: "Schema explorer" }),
  ).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Toggle schema explorer" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "Expand results" }).click();
  await page.getByRole("button", { name: "Restore split view" }).click();
  await expect(
    page.getByRole("button", { name: "Run query", exact: true }),
  ).toBeInViewport();
  for (const width of [320, 390, 520, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 760 });
    await expect
      .poll(() =>
        page.evaluate(() =>
          Array.from(
            document.querySelectorAll(
              "html,.app-header,.editor-tabs,.query-toolbar,.panel-toolbar",
            ),
          )
            .filter((el) => el.scrollWidth > el.clientWidth + 1)
            .map((el) => el.className),
        ),
      )
      .toEqual([]);
  }
});

test("guide, examples, filtered CSV, schema and history search preserve the draft", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("button", { name: "Quick guide" }).click();
  await page.getByRole("button", { name: "Browse examples" }).click();
  await page.getByRole("button", { name: /Find skill gaps/ }).click();
  await expect(page.getByText(/Editor changed/)).toBeVisible();
  await page.getByRole("button", { name: "Run query", exact: true }).click();
  await ready(page);
  await expect(page.locator(".result-footer")).toContainText("7 rows returned");
  await page.getByRole("button", { name: "Filter loaded rows" }).click();
  await page.getByRole("searchbox", { name: "Filter loaded rows" }).fill("sql");
  await expect(page.locator(".filter-strip")).toContainText(
    "1 of 7 loaded rows",
  );
  await page.getByText("Export matches", { exact: true }).click();
  const csv = page.waitForEvent("download");
  await page.getByRole("button", { name: "Raw CSV" }).click();
  expect(
    (await readFile((await (await csv).path())!, "utf8")).trim().split(/\r?\n/),
  ).toEqual(['"skill","people","experts"', '"SQL","5","3"']);
  await page.getByLabel("Filter schema objects").fill("assessed_on");
  await expect(page.locator(".column-hit")).toContainText("assessed_on");
  await page
    .getByRole("button", { name: "Open SELECT for public.employee_skills" })
    .click();
  const sql = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download SQL file" }).click();
  expect(await readFile((await (await sql).path())!, "utf8")).toContain(
    'FROM "public"."employee_skills"\nORDER BY "emp_id", "skill_id"',
  );
  await page.getByRole("button", { name: "History", exact: true }).click();
  await page.getByRole("button", { name: "Search history" }).click();
  await page.getByRole("searchbox", { name: "Search history" }).fill("experts");
  await expect(page.locator(".history-list button")).toHaveCount(1);
  await page.locator(".history-list button").click();
  await expect(page.getByTestId("sql-editor")).toContainText("experts");
  await expect(
    page.getByRole("button", { name: "Query 1", exact: true }),
  ).toHaveCount(1);
});

test("diagnostics locate the submitted SQL and recover an aborted transaction", async ({
  page,
}) => {
  await setup(page);
  await run(page, "BEGIN;");
  await run(page, "SELECT '😀',\n       missing_column FROM employees;");
  await expect(page.locator(".message.error")).toContainText(
    "Line 2, column 8",
  );
  await expect(page.locator(".message.error")).toContainText("42703");
  await page.getByRole("button", { name: "Roll back transaction" }).click();
  await ready(page);
  await expect(page.locator(".status-transaction")).toHaveText("Autocommit");
  await run(page, "SELECT 12345 AS success;");
  await expect(page.getByRole("cell", { name: "12345" })).toBeVisible();
});

test("subscriptions are selectable from the workspace menu with a downloadable, isolated five-table dataset", async ({
  page,
}) => {
  await setup(page);
  const picker = page.getByRole("button", { name: /^Active workspace/ });
  const original = await currentWorkspaceId(page);
  await picker.click();
  await expect(
    page.locator(`.workspace-popover [data-workspace-id="${original}"]`),
  ).toHaveCount(0);
  await expect(
    page.locator('.workspace-popover [data-dataset-id="company"]'),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");
  await selectDatasetFromMenu(page, "Subscriptions");
  await expect(page.getByRole("dialog", { name: "New workspace" })).toHaveCount(
    0,
  );
  await ready(page);
  await expect(picker).toHaveText("Subscriptions Lab");
  await expect(page.locator(".result-footer")).toContainText(
    "194 rows returned",
  );
  await expect(
    page.getByRole("button", { name: /^Inspect public\./ }),
  ).toHaveCount(5);
  await expect(
    page.getByRole("button", { name: "Columns of invoices" }),
  ).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("button", { name: "Examples", exact: true }).click();
  await page.getByRole("button", { name: /Reconcile split captures/ }).click();
  await page.getByRole("button", { name: "Run query", exact: true }).click();
  await expect(page.locator(".result-footer")).toContainText(
    "187 rows returned",
  );
  await expect(page.getByRole("row").nth(1)).toContainText("39.00");
  await picker.click();
  await expect(
    page.locator('.workspace-popover [data-workspace-id="subscriptions-lab"]'),
  ).toHaveCount(0);
  await expect(
    page.locator('.workspace-popover [data-dataset-id="subscriptions"]'),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");
  await selectWorkspaceById(page, original);
  await ready(page);
  await expect(
    page.getByRole("button", { name: "Inspect public.employees" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Inspect public.invoices" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "New workspace" }).click();
  const modal = page.getByRole("dialog", { name: "New workspace" });
  await modal.getByLabel("Starting dataset").selectOption("subscriptions");
  await expect(modal.locator(".dataset-summary")).toContainText(
    "5 tables · 5,071 rows",
  );
  await expect(modal.locator(".dataset-tables div")).toHaveText([
    "plans6",
    "customers480",
    "subscriptions396",
    "invoices1,972",
    "payments2,217",
  ]);
  const file = page.waitForEvent("download");
  await modal.getByRole("button", { name: "Download starter SQL" }).click();
  const downloaded = await file;
  expect(downloaded.suggestedFilename()).toBe("subscriptions-v2.sql");
  const expected = await Promise.all(
    ["schema", "seed", "upgrade-v2"].map((part) =>
      readFile("src/datasets/subscriptions/" + part + ".sql", "utf8"),
    ),
  );
  expect(
    (await readFile(await downloaded.path(), "utf8")).replaceAll("\r\n", "\n"),
  ).toBe(expected.join("\n").replaceAll("\r\n", "\n"));
  await modal.getByRole("button", { name: "Cancel" }).click();
  await expect(picker).toHaveText("Company Lab");
});

test("subscription starter, practice filters and draft restore use the chosen workspace", async ({
  page,
}) => {
  await setup(page);
  await page.getByRole("button", { name: "New workspace" }).click();
  await page.getByLabel("Workspace name").fill("Billing");
  await page.getByLabel("Starting dataset").selectOption("subscriptions");
  await expect(page.locator(".dataset-summary")).toContainText("5,071 rows");
  await page.getByRole("button", { name: "Create workspace" }).click();
  await ready(page);
  await expect(page.locator(".result-footer")).toContainText(
    "194 rows returned",
  );
  await page.getByRole("button", { name: "New query tab" }).click();
  const input = page.getByRole("textbox", { name: "SQL editor", exact: true });
  await input.focus();
  await page.keyboard.insertText("SELECT 18459 AS saved;");
  await expect(page.getByTestId("sql-editor")).toContainText("18459");
  await page.reload();
  await ready(page);
  await expect(page.getByTestId("sql-editor")).toContainText("18459");
  await expect(page.getByText("No results yet")).toBeVisible();
  await page.getByRole("button", { name: "Interviews", exact: true }).click();
  await expect(
    page.getByRole("combobox", { name: "Dataset", exact: true }),
  ).toHaveValue("subscriptions");
  await expect(page.locator(".progress-summary")).toContainText(
    "0 of 100 complete",
  );
  await page.getByLabel("Search practice titles").fill("Reconcile");
  await expect(
    page.getByRole("heading", { name: "Reconcile subscription invoices" }),
  ).toBeVisible();
});

test("multi-block changes and truncation survive reload", async ({ page }) => {
  await setup(page);
  await run(
    page,
    `CREATE TABLE blocks AS SELECT n, repeat(md5(n::text), 16) AS payload FROM generate_series(1,3200) n;
  CREATE UNIQUE INDEX blocks_id ON blocks(n);`,
  );
  await run(
    page,
    "UPDATE blocks SET payload = 'saved' WHERE n IN (1, 997, 2500, 3200);",
  );
  await page.reload();
  await ready(page);
  await run(
    page,
    "SELECT COUNT(*) AS total, COUNT(*) FILTER(WHERE payload='saved') AS updated, SUM(length(payload)) AS bytes FROM blocks;",
  );
  await expect(
    page.getByRole("cell", { name: "3200", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("cell", { name: String(3196 * 512 + 20), exact: true }),
  ).toBeVisible();
  await run(
    page,
    "TRUNCATE blocks; INSERT INTO blocks VALUES (44,'only row');",
  );
  await page.reload();
  await ready(page);
  await run(page, "SELECT * FROM blocks;");
  await expect(page.getByRole("cell", { name: "only row" })).toBeVisible();
  await expect(page.locator(".result-footer")).toContainText("1 row returned");
});

test("records warm execution and cold-start measurements", async ({
  page,
  browser,
}) => {
  const start = performance.now();
  await setup(page);
  const cold = performance.now() - start;
  const samples: number[] = [];
  for (let i = 0; i < 12; i++) {
    await run(
      page,
      `SELECT n, n::numeric / 7 AS quotient FROM generate_series(1,1000) AS n /* sample ${i} */;`,
    );
    await expect(page.locator(".result-footer")).toContainText(
      "1,000 rows returned",
    );
    samples.push(
      Number.parseFloat(await page.locator(".status-timing").innerText()),
    );
  }
  const timings = samples.slice(2).sort((a, b) => a - b);
  console.log(
    `Benchmark ${browser.browserType().name()} ${browser.version()}: cold seeded workspace ${cold.toFixed(0)} ms, warm 1,000-row query p50 ${((timings[4] + timings[5]) / 2).toFixed(1)} ms, p95 ${timings[9].toFixed(1)} ms (n=10)`,
  );
  expect(timings.every(Number.isFinite)).toBe(true);
});

test("a quota error during reset preserves the original storage generation", async ({
  page,
}) => {
  await setup(page);
  await workspace(page, "Quota recovery");
  await run(
    page,
    "CREATE TABLE saved(id int PRIMARY KEY); INSERT INTO saved VALUES (42);",
  );
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (
      value: unknown,
      key?: IDBValidKey,
    ) {
      if (this.name === "workspaces") {
        IDBObjectStore.prototype.put = put;
        throw new DOMException(
          "Simulated storage quota exceeded",
          "QuotaExceededError",
        );
      }
      return put.call(this, value, key);
    };
  });
  await page.getByRole("button", { name: "Workspace settings" }).click();
  await page.getByRole("button", { name: "Reset workspace" }).click();
  await page.getByRole("button", { name: "Reset workspace" }).last().click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "storage quota exceeded",
  );
  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.reload();
  await ready(page);
  await run(page, "SELECT id FROM saved;");
  await expect(
    page.getByRole("cell", { name: "42", exact: true }),
  ).toBeVisible();
});

test("a stopped worker leaves the interface responsive and can reopen committed data", async ({
  page,
}) => {
  await setup(page);
  await enterSql(page, "SELECT pg_sleep(12);");
  await page.getByRole("button", { name: "Run query", exact: true }).click();
  await page.getByRole("button", { name: "Stop", exact: true }).click();
  await page.getByRole("button", { name: "Stop worker" }).click();
  await expect(page.locator(".status-state")).toHaveText("Disconnected");
  await page.getByRole("button", { name: "Reopen" }).click();
  await ready(page);
  await run(page, "SELECT name FROM employees WHERE emp_id=101;");
  await expect(
    page.getByRole("cell", { name: "Priya", exact: true }),
  ).toBeVisible();
});

test("twenty workspace switches release previous database workers", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(
    browserName !== "chromium",
    "Heap sampling uses Chromium's debugging protocol.",
  );
  test.setTimeout(150000);
  await setup(page);
  const initial = await currentWorkspaceId(page);
  await workspace(page, "Switch benchmark");
  const second = await currentWorkspaceId(page);
  const cdp = await context.newCDPSession(page);
  const heap = async () => {
    await cdp.send("HeapProfiler.collectGarbage");
    return (await cdp.send("Runtime.getHeapUsage")).usedSize;
  };
  const workers = () =>
    page.workers().filter((worker) => worker.url().includes("db.worker"))
      .length;
  const samples: number[] = [];
  for (let i = 0; i < 20; i++) {
    await selectWorkspaceById(page, i % 2 ? second : initial);
    await ready(page);
    await expect.poll(workers).toBe(1);
    if (i === 1 || i === 9 || i === 19) samples.push(await heap());
  }
  console.log(
    `Post-GC page heap after workspace switches 2, 10, and 20: ${samples.map((bytes) => (bytes / 1048576).toFixed(2)).join(", ")} MiB`,
  );
  await cdp.detach();
});

async function loadVersionOne(page: Page, dataset: string, edit: string) {
  const workerURL = page
    .workers()
    .find((worker) => worker.url().includes("db.worker"))!
    .url();
  const seed =
    (await readFile("src/datasets/" + dataset + "/schema.sql", "utf8")) +
    "\n" +
    (await readFile("src/datasets/" + dataset + "/seed.sql", "utf8"));
  await page.evaluate(
    async ({ workerURL, seed, dataset, edit }) => {
      await navigator.locks.request("sql-workbench:legacy", async () => {
        const generation = crypto.randomUUID();
        const storage =
          (dataset === "company" ? "sql-lab-" : "sql-lab-blocks-") + generation;
        const worker = new Worker(workerURL, { type: "module" });
        let id = 0;
        function send(request: Operation) {
          return new Promise<void>((resolve, reject) => {
            worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) =>
              data.ok ? resolve() : reject(new Error(data.error.message));
            worker.onerror = (event) => reject(new Error(event.message));
            worker.postMessage({ generation, id: ++id, request });
          });
        }
        try {
          await send({
            op: "open",
            storage,
            seed,
            fresh: dataset !== "company",
          });
          await send({
            op: "execute",
            sql: edit,
          });
          await send({ op: "close" });
        } finally {
          worker.terminate();
        }
        await new Promise<void>((resolve, reject) => {
          const request = indexedDB.open("sql-workbench-metadata");
          request.onsuccess = () => {
            const db = request.result;
            const tx = db.transaction(["workspaces", "drafts"], "readwrite");
            tx.objectStore("drafts").put(
              {
                tabs: [{ id: "draft", title: "Notes", text: "SELECT 67899;" }],
                current: "draft",
                history: [],
              },
              "legacy",
            );
            tx.objectStore("workspaces").add(
              {
                id: "legacy",
                dataset,
                version: 1,
                createdAt: Date.now(),
                title: "Legacy",
                storage,
              },
              "legacy",
            );
            tx.oncomplete = () => {
              db.close();
              resolve();
            };
            tx.onabort = () => reject(tx.error);
          };
          request.onerror = () => reject(request.error);
        });
      });
      sessionStorage.setItem("sql-lab-current", "legacy");
    },
    { workerURL, seed, dataset, edit },
  );
  await page.reload();
  await expect(page.locator(".status-state")).toHaveText("Ready", {
    timeout: 45000,
  });
}

test("saved lab expansion preserves edits and drafts and runs only once", async ({
  page,
}) => {
  test.setTimeout(150000);
  await setup(page);
  await loadVersionOne(
    page,
    "subscriptions",
    `UPDATE plans SET name='Existing edit' WHERE id=1;
    CREATE TABLE local_notes(id integer PRIMARY KEY, note text);
    INSERT INTO local_notes VALUES(1,'Personal note');
    INSERT INTO customers VALUES(9000,'Custom',DATE '2024-05-05');`,
  );
  await expect(page.getByTestId("sql-editor")).toContainText("67899");
  await expect(page.getByText(/Added more practice rows/)).toBeVisible();
  const inspect =
    "SELECT name, (SELECT note FROM local_notes WHERE id=1) AS note, (SELECT COUNT(*) FROM customers) AS customers, (SELECT COUNT(*) FROM payments) AS payments FROM plans WHERE id=1;";
  for (let visit = 0; visit < 2; visit++) {
    if (visit) {
      await page.reload();
      await ready(page);
      await expect(page.getByText(/Added more practice rows/)).toHaveCount(0);
    }
    await run(page, inspect);
    for (const value of ["Existing edit", "Personal note", "481", "2217"])
      await expect(
        page.getByRole("cell", { name: value, exact: true }),
      ).toBeVisible();
  }
  await page.getByRole("button", { name: "Workspace settings" }).click();
  await expect(page.locator(".settings-badge")).toHaveText("Subscriptions v2");
  await page.getByRole("button", { name: "Reset workspace" }).click();
  await page.getByRole("button", { name: "Reset workspace" }).last().click();
  await expect(page.getByText("Workspace reset.")).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await run(page, "SELECT COUNT(*) FROM customers;");
  await expect(
    page.getByRole("cell", { name: "480", exact: true }),
  ).toBeVisible();
});

test("saved lab expansion leaves conflicting user IDs untouched", async ({
  page,
}) => {
  await setup(page);
  await loadVersionOne(
    page,
    "education",
    "INSERT INTO students VALUES (10001,'Custom student',DATE '2024-05-05');",
  );
  await expect(page.getByText(/Kept the original data/)).toBeVisible();
  await run(
    page,
    "SELECT name,(SELECT COUNT(*) FROM results) AS total FROM students WHERE id=10001;",
  );
  await expect(
    page.getByRole("cell", { name: "Custom student" }),
  ).toBeVisible();
  await expect(
    page.getByRole("cell", { name: "260", exact: true }),
  ).toBeVisible();
});

test("saved lab expansion keeps the source database after an insert fails", async ({
  page,
}) => {
  await setup(page);
  await loadVersionOne(
    page,
    "software-qa",
    "INSERT INTO projects VALUES (9000,'Reporting');",
  );
  await expect(page.getByText(/Could not add practice rows/)).toBeVisible();
  await run(
    page,
    "SELECT name,(SELECT COUNT(*) FROM test_results) AS total FROM projects WHERE id=9000;",
  );
  await expect(page.getByRole("cell", { name: "Reporting" })).toBeVisible();
  await expect(
    page.getByRole("cell", { name: "500", exact: true }),
  ).toBeVisible();
});

test("saved lab expansion respects altered tables and explicitly restored snapshots", async ({
  page,
}) => {
  test.setTimeout(150000);
  await setup(page);
  await loadVersionOne(
    page,
    "banking",
    "ALTER TABLE accounts ADD COLUMN memo text DEFAULT 'My note';",
  );
  await expect(page.getByText(/Kept the original data/)).toBeVisible();
  await run(page, "SELECT DISTINCT memo FROM accounts;");
  await expect(page.getByRole("cell", { name: "My note" })).toBeVisible();

  // Make this snapshot eligible by shape, then explicitly restore it.
  await run(page, "ALTER TABLE accounts DROP COLUMN memo;");
  await page.getByRole("button", { name: "Workspace settings" }).click();
  await expect(page.locator(".settings-badge")).toHaveText("Banking v1");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download snapshot" }).click();
  const snapshot = await readFile((await (await download).path())!);
  await expect(page.getByText("Snapshot downloaded.")).toBeVisible();
  await page.getByRole("button", { name: "Restore snapshot" }).click();
  await page.getByLabel("Snapshot file").setInputFiles({
    name: "banking.sql-lab",
    mimeType: "application/octet-stream",
    buffer: snapshot,
  });
  await page.getByRole("button", { name: "Restore snapshot" }).last().click();
  await expect(page.getByText("Snapshot restored.")).toBeVisible();
  await page.reload();
  await ready(page);
  await run(page, "SELECT COUNT(*) FROM transactions;");
  await expect(
    page.getByRole("cell", { name: "360", exact: true }),
  ).toBeVisible();
});

test("six expanded datasets open through the workspace switcher", async ({
  page,
}) => {
  test.setTimeout(200000);
  await setup(page);
  for (const [name, table, total] of [
    ["Subscriptions", "payments", 2217],
    ["E-commerce", "order_items", 1960],
    ["Banking", "transactions", 3240],
    ["Education", "results", 1340],
    ["Healthcare", "appointments", 664],
    ["Software QA", "test_results", 2228],
  ] as const) {
    await selectDatasetFromMenu(page, name);
    await ready(page);
    await expect(
      page.getByRole("button", {
        name: "Inspect public." + table,
        exact: true,
      }),
    ).toBeVisible();
    await run(page, `SELECT COUNT(*) AS row_total FROM public.${table};`);
    await expect(
      page.getByRole("cell", { name: String(total), exact: true }),
    ).toBeVisible();
  }
  await selectWorkspaceById(page, "company-lab");
  await ready(page);
  await expect(
    page.getByRole("button", { name: "Inspect public.employees" }),
  ).toBeVisible();
});

test("a legacy IndexedDB generation can reopen and reset to Company v1", async ({
  page,
}) => {
  await setup(page);
  await loadVersionOne(
    page,
    "company",
    "UPDATE employees SET name='Legacy edit' WHERE emp_id=101;",
  );
  await run(page, "SELECT name FROM employees WHERE emp_id=101;");
  await expect(page.getByRole("cell", { name: "Legacy edit" })).toBeVisible();
  await page.getByRole("button", { name: "Workspace settings" }).click();
  await page.getByRole("button", { name: "Reset workspace" }).click();
  await page.getByRole("button", { name: "Reset workspace" }).last().click();
  await expect(page.getByText("Workspace reset.")).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await expect(
    page.getByRole("button", { name: "Inspect public.skills" }),
  ).toHaveCount(0);
  await run(page, "SELECT name FROM employees WHERE emp_id=101;");
  await expect(page.getByRole("cell", { name: "Priya" })).toBeVisible();
});
