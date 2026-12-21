# Deterministic datasets

The six labs below contain **21,912 synthetic rows** across 46 tables, including 17,210 new rows. Company stays at 619 rows across ten tables in version 2. The older Company fixture has 590 rows in eight tables.

| Dataset       | Tables | Original rows | Expanded rows | Added | What to explore                                                                       |
| ------------- | -----: | ------------: | ------------: | ----: | ------------------------------------------------------------------------------------- |
| Subscriptions |      5 |           966 |         5,071 | 4,105 | Six plans, nine cohorts, unpaid invoices, split captures and payment retries          |
| E-commerce    |     10 |         1,250 |         4,596 | 3,346 | Multi-item baskets, stockouts, dispatch delays and returns                            |
| Banking       |      7 |           564 |         4,233 | 3,669 | Signed transactions, same-day entries, loan balances and repayments                   |
| Education     |      7 |           694 |         2,582 | 1,888 | A new intake, course enrollment, exams and pending grades                             |
| Healthcare    |      8 |           624 |         2,682 | 2,058 | Repeat visits, patients with no visits, partial and split payments                    |
| Software QA   |      9 |           604 |         2,748 | 2,144 | Release comparisons, untriaged failures and deliberately inconsistent staging records |

## Existing workspaces

Use **Switch workspace** to open a saved lab. The first open of a compatible version 1 lab adds rows on a separate copy, then switches to version 2 only after success. This can take longer than subsequent opens. Edited rows, other tables, drafts and history are retained. The new rows have IDs between 10,001 and 19,999 and only reference other rows from the expansion. Filter on `id >= 10001 AND id < 20000` to inspect this group in a fresh lab.

A modified starter schema, a conflicting ID or unique value, or insufficient storage can prevent the upgrade. The existing workspace remains usable. For an independent copy, choose **New workspace** and select the dataset. Check the version under **Workspace settings**. Reset replaces data with that workspace's recorded version and discards edits. A restored snapshot retains the data in the snapshot. The examples always describe the original fixture for the workspace version.

`schema.sql` and `seed.sql` in each dataset directory still produce version 1. Version 2 also runs `upgrade-v2.sql`. Download the complete version 2 script in the new workspace dialog. Challenge grading still uses the version pinned by each question.

`npm run validate:datasets` verifies table and row counts, version checksums, and foreign key validation on fresh PostgreSQL sessions. `npm run validate:content` tests examples and challenge references across base and altered fixtures. The curriculum has 230 guided exercises, 600 medium interview questions, 117 classic questions and 30 QA scenarios. The applied track uses related schemas across domains to practice the same SQL concept on different data.

## Interview question coverage

Each expanded lab has 100 medium questions on its version 2 seed. The 11 topics have the same distribution across labs.

| Questions per lab | Topics                                                        |
| ----------------: | ------------------------------------------------------------- |
|                10 | Business cases specific to the lab                            |
|                30 | Joins and sets, grouping, statistics                          |
|                20 | Ranking, window functions                                     |
|                20 | Dates, reporting                                              |
|                16 | Text and lists, data preparation                              |
|                 4 | Two updates, one delete and one insert, each with `RETURNING` |

The six lab files in [the question bank](../src/content/interviews/) define the business cases and data changes. Shared SQL techniques are applied to each lab's own tables, event dates, metrics and relationships. The [domain definitions](../src/content/interviews/domains.ts) describe the exact input rows and the alternate records used for grading. For example, a grade of zero counts in Education while a pending mark does not. Learn how to compare your result in the [practice guide](QUICKSTART.md#interview-practice).

The original 117 questions retain their IDs and fixture versions under **Classic**. The six new sets have separate IDs. Editing or resetting a saved lab does not change the sample answers.

## What to try

The **Examples** menu opens a new tab. The app offers 21 examples across the seven current datasets and two for a blank workspace. Each has a tested row count and first row. Reset, restore and SQL edits can change what you see. After a cross-dataset restore the examples still describe the workspace’s original seed. Explorer shows the actual database.

| Dataset       | Join or check                                                                        | Expected result on a fresh copy                                                                   |
| ------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Company       | Join `skills` to `employee_skills` by `skill_id` with a left join.                   | 7 skills. Accessibility has no practitioners. The 5 SQL practitioners include 3 at level 4 or 5.  |
| Company       | Use `LAG(salary)` over each employee’s `effective_on` dates in `salary_history`.     | 4 employees have a previous salary. Priya’s increase is 8,500.00.                                 |
| Subscriptions | Compare `invoices.amount` with the sum of captured payments per invoice.             | 1,778 settled and 194 unpaid. Use the [full exercise](QUICKSTART.md#try-the-new-billing-dataset). |
| E-commerce    | Join `products.id` to `inventory.product_id` and filter for zero on hand.            | 16 products, with Product 90 the most expensive at 292.50.                                        |
| Banking       | Group `accounts.balance` by branch.                                                  | Branch 1 has 13 accounts with a total of 57,521.10. Only the new accounts have full ledgers.      |
| Education     | Join `students.id` to `results.student_id` and find 100 marks.                       | 27 scores, beginning with Student 66 on exam 18 in result ID order.                               |
| Healthcare    | Left join `invoices` to `payments` and keep unmatched bills.                         | 112 invoices. Invoice 58 is the first by ID.                                                      |
| Software QA   | Join `test_results.id` to `defects.result_id` and look for failures without defects. | 114 failures without a defect. Result 104 is the first.                                           |

## How billing works

Select **Subscriptions Lab** under **Switch workspace**, or **Subscriptions** under **Built-in datasets** if you have no saved billing lab. The [schema](../src/datasets/subscriptions/schema.sql), [original rows](../src/datasets/subscriptions/seed.sql) and [expansion](../src/datasets/subscriptions/upgrade-v2.sql) build 5,071 rows. See the [billing walkthrough](QUICKSTART.md#try-the-new-billing-dataset) for a reconciliation query.

| Table           |  Rows | Meaning                                                                   |
| --------------- | ----: | ------------------------------------------------------------------------- |
| `plans`         |     6 | Monthly prices for Solo, Team, Studio, Launch, Growth and Scale           |
| `customers`     |   480 | Signups across six regions, including 84 customers without a subscription |
| `subscriptions` |   396 | A customer's plan and active date range                                   |
| `invoices`      | 1,972 | Amounts due for individual billing periods                                |
| `payments`      | 2,217 | Captured and failed attempts against invoices                             |

Each subscription starts on `started_on` and stops before `ended_on`. A null end means it remains open in the sample. The 2024 cohorts have up to four observed billing periods. The 2025 cohorts have up to six. Churn comparisons use the same two-month window for every cohort. A plan snapshot measures monthly list prices on one date, while collections cover the full sample.

| Example                            | Fresh version 2 result                                               |
| ---------------------------------- | -------------------------------------------------------------------- |
| Unpaid invoices                    | 194, including 150 without attempts and 44 with failed attempts only |
| Active plans on May 1, 2024        | 28 Solo, 27 Team and 25 Studio subscriptions, worth 3,652.75 monthly |
| Churn by the two-month anniversary | 16 of 32 for March 2024. Each 2025 cohort has 5 of 50.               |
| Split captures                     | All 187 invoices have two captures and zero remaining balance.       |
| Payment retries                    | 208 invoices have a capture after a failed attempt.                  |
| All invoices                       | 128,688.50 billed, 115,963.64 captured and 12,724.86 outstanding     |
| Customers who never subscribed     | 84 across six regions                                                |

Group captured payments by invoice before summing invoice totals. Split payments and successful retries can overlap. Both are included in the 1,778 settled invoices.

## Reading the added rows

- E-commerce has 480 new orders with three items each. Of these, 420 are paid, 360 have shipped and 40 have a return.
- Each new bank account has 12 ledger entries that reconcile to its closing balance. The original balance samples remain independent of the old ledger.
- The new education cohort has 180 learners, each enrolled in three courses with two exams per course. Use `COUNT(marks)` to exclude pending marks while keeping zeros.
- Of the 420 new healthcare invoices, 252 are fully paid, 84 are partially paid and 84 have no payments.
- Each new QA run covers 16 cases in its own project. Of the 192 new failures, 128 have a defect and 64 await triage. Invalid tester IDs and status mismatches in staging are intentional.

## Adding or changing a dataset

1. Preserve existing fixture bytes and checksums. Use a new version for changes and resolve older versions in `seedFor`. Keep fixed dates, stable keys, explicit ordering and deterministic synthetic values.
2. Register the title, description, version and per-table counts in `manifests.ts`. Add starting queries and result expectations in `examples.ts`. The first query must be safe to execute automatically on a newly created workspace.
3. Hash the exact seed string returned by `seedFor` after normalizing CRLF to LF. Add fixture assertions for the business rules and coverage of missing or duplicate rows. Validate both older and current versions.
4. Pin challenges to their fixture versions. Check the reference against altered fixtures including a case where an obvious shortcut fails. Keep historical progress IDs stable.
5. Run `npm run validate:datasets`, `npm run validate:content` and `npm run check`. Run the browser matrix after the build and record the release evidence.
