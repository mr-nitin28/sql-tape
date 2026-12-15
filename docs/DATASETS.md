# Deterministic datasets

All fixtures are synthetic. Each workspace records a dataset and version. Creating a new workspace uses the latest version. Resetting one uses its original version. To explore newer data without losing edits, create a separate workspace. The initial application dataset is Company v2.

SQL files live in `src/datasets/<id>/schema.sql` and `seed.sql`. Company v2 adds `upgrade-v2.sql` when seeding a fresh database. Counts refer to the initial rows, including QA staging.

| Dataset          | Tables |  Rows | Special cases                                                                                                                                                  |
| ---------------- | -----: | ----: | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Company v2       |     10 |   619 | Department and salary gaps, ties, reporting lines, attendance, salary changes, skill assessments and an uncovered skill                                        |
| Subscriptions v1 |      5 |   966 | Three monthly plans, churn, unpaid invoices, split captures and successful retries                                                                             |
| Company v1       |      8 |   590 | Preserved reset and grading fixture with salary ties and missing department and salary                                                                         |
| E-commerce       |     10 | 1,250 | Categories, products, ordered items, inventory, shipments, returns, and partial payment coverage                                                               |
| Banking          |      7 |   564 | Signed ledger amounts, repeated dates, accounts with varied activity, and loans                                                                                |
| Education        |      7 |   694 | Repeated enrollments and marks, student relationships, and exam groups                                                                                         |
| Healthcare       |      8 |   624 | Synthetic aliases, visits, clinical training records, and invoice/payment coverage                                                                             |
| Software QA      |      9 |   604 | Eight core tables and a deliberately unconstrained staging table for duplicates, missing fields, invalid tester references, and mismatched statuses or amounts |

`npm run validate:datasets` verifies table and row counts, version checksums, and foreign key validation on fresh PostgreSQL sessions. `npm run validate:content` tests examples and challenge references across base and altered fixtures. The curriculum has 230 guided exercises, 117 interview questions and 30 QA scenarios. The applied track uses related schemas across domains to practice the same SQL concept on different data.

## What to try

The **Examples** menu opens a new tab. The app offers 17 examples across the seven current datasets and two for a blank workspace. Each has a tested row count and first row. Reset, restore and SQL edits can change what you see. After a cross-dataset restore the examples still describe the workspace’s original seed. Explorer shows the actual database.

| Dataset       | Join or check                                                                        | Expected result on a fresh copy                                                                       |
| ------------- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| Company       | Join `skills` to `employee_skills` by `skill_id` with a left join.                   | 7 skills. Accessibility has no practitioners. The 5 SQL practitioners include 3 at level 4 or 5.      |
| Company       | Use `LAG(salary)` over each employee’s `effective_on` dates in `salary_history`.     | 4 employees have a previous salary. Priya’s increase is 8,500.00.                                     |
| Subscriptions | Compare `invoices.amount` with the sum of captured payments per invoice.             | 320 settled and 32 unpaid. Use the [full exercise](QUICKSTART.md#try-the-new-billing-dataset).        |
| E-commerce    | Join `products.id` to `inventory.product_id` and filter for zero on hand.            | 6 products, with Product 90 the most expensive at 292.50.                                             |
| Banking       | Group `accounts.balance` by branch.                                                  | Branch 1 has 13 accounts with a total of 57,521.10. Balances and transaction samples are independent. |
| Education     | Join `students.id` to `results.student_id` and find 100 marks.                       | 3 scores, beginning with Student 66 on exam 18 in result ID order.                                    |
| Healthcare    | Left join `invoices` to `payments` and keep unmatched bills.                         | 28 invoices. Invoice 58 is the first by ID.                                                           |
| Software QA   | Join `test_results.id` to `defects.result_id` and look for failures without defects. | 50 failures without a defect. Result 104 is the first.                                                |

## How billing works

Customers sign up across four regions. Of 120 customers, 96 begin subscriptions. A subscription links a customer to one plan. Its `started_on` date is inclusive and `ended_on` is exclusive. A null end means the subscription is still open at the end of the sample. Each subscription has at most four observed billing periods. Sixteen end after two periods. These are fixed observation windows, so calendar-month totals do not measure churn on their own.

There are 352 invoices and 395 payment attempts. A failed attempt contributes zero revenue. Some payments split one invoice into two captured amounts, with the second capture taking the remaining cents. The sample has 25 split invoices and 46 successful retries. Do not sum invoice amounts after joining multiple payment attempts. Aggregate at the invoice level first.

## Adding or changing a dataset

1. Preserve existing fixture bytes and checksums. Use a new version for changes and resolve older versions in `seedFor`. Keep fixed dates, stable keys, explicit ordering and deterministic synthetic values.
2. Register the title, description, version and per-table counts in `manifests.ts`. Add starting queries and result expectations in `examples.ts`. The first query must be safe to execute automatically on a newly created workspace.
3. Hash the exact seed string returned by `seedFor` after normalizing CRLF to LF. Add fixture assertions for the business rules and coverage of missing or duplicate rows. Validate both older and current versions.
4. Pin challenges to their fixture versions. Check the reference against altered fixtures including a case where an obvious shortcut fails. Keep historical progress IDs stable.
5. Run `npm run validate:datasets`, `npm run validate:content` and `npm run check`. Run the browser matrix after the build and record the release evidence.
