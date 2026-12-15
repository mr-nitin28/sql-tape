import { test, expect } from "@playwright/test";
import type { Draft, Workspace } from "../../src/storage/local";

test("fresh initialization survives an invalid template and recovery preserves newer text", async ({
  page,
  context,
}) => {
  let requested = false;
  await context.route("**/empty-*.tar.gz", async (route) => {
    requested = true;
    await route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<html>Missing template</html>",
    });
  });
  await page.goto("/");
  await expect(page.getByRole("table", { name: "Query result" })).toContainText(
    "Priya",
    { timeout: 30000 },
  );
  await expect(page.locator(".status-state")).toHaveText("Ready");
  expect(requested).toBe(true);
  // Simulate a pending draft from before a different writer changed its base.
  await page.evaluate(async () => {
    function read<T>(request: IDBRequest<T>) {
      return new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    }
    const db = await read(indexedDB.open("sql-workbench-metadata"));
    try {
      const workspace: Workspace = await read(
        db
          .transaction("workspaces")
          .objectStore("workspaces")
          .get("company-lab"),
      );
      const draft: Draft = await read(
        db.transaction("drafts").objectStore("drafts").get(workspace.id),
      );
      const current = { ...draft.tabs[0], text: "SELECT 'pending edit';" };
      sessionStorage.setItem(
        "sql-lab-edit:" + workspace.storage,
        JSON.stringify({ current, previous: "SELECT 'older draft';" }),
      );
    } finally {
      db.close();
    }
  });
  await page.reload();
  await expect(page.locator(".status-state")).toHaveText("Ready");
  await expect(
    page.getByRole("button", { name: "Recovered · Query 1", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("sql-editor")).toContainText("pending");
  await expect(page.getByText("No results yet")).toBeVisible();
  await page.getByRole("button", { name: "Query 1", exact: true }).click();
  await expect(page.getByTestId("sql-editor")).toContainText("employees");
});
