# First session in SQL Workbench Lab

## Open your lab

In PowerShell, start in the project directory.

```powershell
Set-Location 'D:\zamx\Production\sqltape'
npm ci
npm run dev
```

Install once with `npm ci` after checkout or a lockfile change. On later visits just run `npm run dev`. Open the **Local** address printed in the terminal. Use the same browser profile, host and port to find the same data. Keep the terminal running while you work.

Wait for **Ready**. Your first visit creates **Company Lab** and runs a read-only query. You should see 12 employees, with Priya first. On later visits the editor restores your tabs. Choose **Run query** to refresh the output. A saved script that edits data is never replayed at launch.

## Find your way around

- The workspace name in the top bar tells you which database is active. The **+** next to it creates a workspace. The **+** beside the SQL tabs opens a new query in the current workspace.
- In **Explorer**, expand a table to see column types. A key marks a primary key. A link marks a foreign key. Hover over a column to see the full type and referenced table.
- Drag the divider between the editor and results, or focus it with Tab and press the arrow keys. Use **Expand editor** or **Expand results** for more room. **Restore split view** or Esc brings both panels back. Running SQL from the expanded editor also restores the output.
- **Explain** shows the PostgreSQL plan for your selection or the active tab. On a narrow screen, choose **Run options → Explain query**.

## Run and verify a query

1. Select **Examples**, then **Headcount by department**. A separate tab opens. The previous output remains labelled until you run the new query.
2. Choose **Run query** or press Ctrl+Enter on Windows and Linux or Cmd+Enter on macOS. If any SQL is selected, only that selection runs. Use **Run options → Run all SQL** to ignore the selection.
3. Check the four returned rows. A fresh Company database returns Engineering with 5 people, QA with 4, HR with 2 and Operations with 0. Kiran has no assigned department, so the total headcount here is 11.
4. Select the magnifying glass beside **Export CSV**. Enter `operations` to find the zero. **Export matches** downloads the matching rows. Search covers the displayed sample of up to 1,000 rows. Use SQL `WHERE` to filter the full database.
5. Open **History** and search for `COUNT`. Click a result to reopen the submitted SQL without running it. **Download SQL file** saves the entire active tab. A database snapshot excludes editor tabs.

## Try the new billing dataset

1. In the top bar, select **Subscriptions Lab** under **Switch workspace**. If you have never opened it, select **Subscriptions** under **Built-in datasets**. For a separate copy use **New workspace → Starting dataset → Subscriptions**.
2. The expanded lab has five tables and 5,071 starting rows. A new lab runs the unpaid invoices example and returns 194 rows. A saved lab keeps your tabs. Choose **Examples** to open a sample without replacing a draft.
3. Open **Examples → Reconcile split captures** and choose **Run query**. Expect 187 invoices, each with two captures and zero balance. **Churn in the first two months** shows nine cohorts. The March 2024 cohort has 16 cancellations among 32 starts.
4. Check **Workspace settings** for the version. Compatible saved labs upgrade once when opened. If a conflict keeps your database on version 1, create a fresh version 2 workspace to compare the expanded data. Keep the old workspace for your edits.

For a standalone PostgreSQL script, use **Download starter SQL** in the setup dialog. Run it once in a blank database. It contains the schema and the full version 2 dataset. Use a workspace snapshot to preserve your own changes.

Open a new tab with **+** and run this independent check. The query groups by invoice before counting. An invoice can have a failed attempt, a later successful attempt or multiple captured payments.

```sql
WITH by_invoice AS (
    SELECT i.id, i.amount,
           COUNT(p.id) FILTER (WHERE p.status = 'captured') AS captures,
           COALESCE(SUM(p.amount) FILTER (WHERE p.status = 'captured'), 0) AS paid,
           COUNT(p.id) FILTER (WHERE p.status = 'failed') AS failures
    FROM invoices i
    LEFT JOIN payments p ON p.invoice_id = i.id
    GROUP BY i.id, i.amount
)
SELECT COUNT(*) AS invoices,
       COUNT(*) FILTER (WHERE paid = amount) AS settled,
       COUNT(*) FILTER (WHERE paid = 0) AS unpaid,
       COUNT(*) FILTER (WHERE captures > 1) AS split,
       COUNT(*) FILTER (WHERE failures > 0 AND captures > 0) AS recovered
FROM by_invoice;
```

| invoices | settled | unpaid | split | recovered |
| -------: | ------: | -----: | ----: | --------: |
|     1972 |    1778 |    194 |   187 |       208 |

Split and recovered invoices overlap with the settled group. The categories are not all additive. The interview **Reconcile subscription invoices** also tests partial payments and overpayments.

## Explore or edit data

- Type a table or column name in **Explorer**. A matching column expands its table. The code icon opens a quoted SELECT with a 100-row limit. It uses the row key for ordering whenever available.
- Click the table name for its structure, rows, keys and CSV tools. **Relationships** shows how the tables connect. On a phone, open Explorer using the panel icon at the start of the tab strip.
- For a blank database choose **New workspace → Empty workspace**. Use **New table** or run DDL. **Open SQL file** lets you review a script in the editor. **Workspace settings → Import SQL script** executes a file after confirmation.
- For a safe rehearsal run this entire script in the billing workspace. Open **Result set** to see the update at step 2 and the restored value at step 4.

```sql
BEGIN;
UPDATE plans SET monthly_price = monthly_price + 1 WHERE id = 1
RETURNING monthly_price;
ROLLBACK;
SELECT monthly_price FROM plans WHERE id = 1;
```

The two values on fresh data are 13.50 and 12.50. All tabs in one workspace share the same transaction. Finish it before switching workspaces.

## Interview practice

1. Open **Interviews**. **Medium** contains 600 questions. Subscriptions, E-commerce, Banking, Education, Healthcare and Software QA each have 100. The page selects your current lab when it belongs to that group. From Company or an empty workspace, it starts on **All datasets**. Choose **Classic** for the previous 117 questions and their saved progress.
2. Choose a **Dataset** to stay in one lab. Use **Topic** or search the titles to narrow the list. Progress counts the visible questions. Filters change the practice data without switching your saved workbench database.
3. Select **Schema** to expand the practice tables, see column types and follow foreign keys. **Expected output** shows the reference result from the built-in data. Use the arrows beneath the table to page through it. On small screens, the output and schema appear below the editor.
4. Write one PostgreSQL statement in **Your SQL**. Match the column order, values, duplicates and any requested row order. Use **Check answer** or Ctrl/Cmd+Enter. **Your output** shows the first dataset's rows when the query returns a result. The second check uses different records, so a fixed list of values can fail even when the visible output matches.
5. Try **Hint** for a clue. **Show solution** reveals the reference SQL, a copy button and an explanation. Under **Data changes**, include the requested `RETURNING` columns. Grading checks both the final database and the rows returned by the statement. Practice changes stay in temporary databases.
6. Select **Start assessment** for 10 questions in 15 minutes. Medium assessments sample ten topics from your selected dataset or across all six if no dataset is selected. Search and topic filters clear. The schema remains available. Hints, answers and expected results stay hidden until the assessment ends. The timer and score survive reloads. Draft text only stays in memory while the section remains open.

For a first exercise, choose **Subscriptions → Business cases → Reconcile subscription invoices**. Expect 194 rows. The first invoice is 11 with a billed amount and balance of 12.50. Use all captured payments when computing the balance, including split payments.

## Learn, troubleshoot and back up

Use the arrows above an exercise to move through the filtered list. On a phone, **Browse lessons** or **Browse challenges** opens the filters and list. Interview and QA answers stay in memory when moving between questions in one section. Copy important work before changing sections or reloading the page. Timed assessments use a separate draft for each question.

| Situation                      | What to do                                                                                                                                                                                                             |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| I want guided practice         | In **Learn**, filter by dataset and topic. Open an example or exercise in the workbench. Mark completed lessons to track progress.                                                                                     |
| I want my SQL checked          | In **Interviews** or **QA Lab**, submit a single statement using **Check answer**. The grader uses separate databases. Your workspace edits do not affect grading.                                                     |
| I see an error                 | Open **Messages**. Use the SQLSTATE and the line and column in the submitted SQL. A selection starts at line 1 of the selection. A plan includes the EXPLAIN prefix.                                                   |
| My transaction is aborted      | Choose **Roll back transaction** to discard uncommitted changes or enter `ROLLBACK TO name;` for a savepoint you created earlier.                                                                                      |
| Another tab owns the workspace | Finish work there, close that tab and choose **Reopen** here. You can also open a different workspace.                                                                                                                 |
| My results differ              | Check the active workspace, selected SQL, active result set and filter. Create a separate fresh dataset to compare against the examples.                                                                               |
| I need an independent backup   | Commit first. Use **Workspace settings → Download snapshot** for the database and **Download SQL file** for each important script. Test a restore in a new workspace. Reset and restore replace the selected database. |
| I want to work offline         | Use a production build on localhost or HTTPS. Wait for the first online visit to finish caching the application. Local browser storage can be cleared or evicted.                                                      |
