import { starterSql } from "./manifests";
import type { DatasetId } from "./manifests";

export type Example = {
  title: string;
  sql: string;
  check: string;
  rows: number;
  first: (number | string | null | boolean)[];
  minVersion?: number;
};
type VersionedExample = Example & {
  v2?: Partial<Pick<Example, "title" | "rows" | "first" | "check">>;
};
const examples: Record<DatasetId, VersionedExample[]> = {
  empty: [
    {
      title: "First calculation",
      sql: "SELECT 6 * 7 AS answer, current_database() AS database_name;",
      check: "The answer is 42.",
      rows: 1,
      first: [42, "postgres"],
    },
    {
      title: "Group a list of values",
      sql: `WITH sales(region, amount) AS (
    VALUES ('East', 120), ('West', 75), ('East', 80)
)
SELECT region, SUM(amount)::int AS total
FROM sales
GROUP BY region
ORDER BY total DESC;`,
      check: "East totals 200 and West totals 75.",
      rows: 2,
      first: ["East", 200],
    },
  ],
  company: [
    {
      title: "Employees by salary",
      sql: starterSql,
      check:
        "Priya leads with 85,000. Kiran appears last with a missing salary.",
      rows: 12,
      first: [101, "Priya", "Engineering", "85000.00", "2020-01-15"],
    },
    {
      title: "Headcount by department",
      sql: `SELECT d.name AS department, COUNT(e.emp_id)::int AS staff
FROM public.departments d
LEFT JOIN public.employees e USING (dept_id)
GROUP BY d.dept_id, d.name
ORDER BY staff DESC, department;`,
      check:
        "Engineering has 5 employees. Operations has 0 because the left join keeps empty departments.",
      rows: 4,
      first: ["Engineering", 5],
    },
    {
      title: "Find skill gaps",
      minVersion: 2,
      sql: `SELECT s.name AS skill, COUNT(es.emp_id)::int AS people,
       COUNT(*) FILTER (WHERE es.proficiency >= 4)::int AS experts
FROM public.skills s
LEFT JOIN public.employee_skills es USING (skill_id)
GROUP BY s.skill_id, s.name
ORDER BY people, skill;`,
      check:
        "Accessibility has no recorded practitioners. SQL has 5, including 3 experts.",
      rows: 7,
      first: ["Accessibility", 0, 0],
    },
    {
      title: "Trace salary changes",
      minVersion: 2,
      sql: `WITH history AS (
    SELECT emp_id, effective_on, salary,
           LAG(salary) OVER (PARTITION BY emp_id ORDER BY effective_on) AS prior
    FROM public.salary_history
)
SELECT e.name, h.effective_on, h.salary - h.prior AS increase
FROM history h JOIN public.employees e USING (emp_id)
WHERE h.prior IS NOT NULL
ORDER BY increase DESC, e.emp_id;`,
      check: "Four employees received raises. Priya’s increase was 8,500.",
      rows: 4,
      first: ["Priya", "2024-01-01", "8500.00"],
    },
  ],
  subscriptions: [
    {
      title: "Which invoices are still unpaid?",
      sql: `SELECT i.id AS invoice, i.issued_on, i.amount AS outstanding
FROM public.invoices i
WHERE NOT EXISTS (
    SELECT 1 FROM public.payments p
    WHERE p.invoice_id = i.id AND p.status = 'captured'
)
ORDER BY i.id;`,
      check:
        "Invoice 11 is the first unpaid bill. A failed attempt does not settle an invoice.",
      rows: 32,
      v2: { rows: 194 },
      first: [11, "2024-05-01", "12.50"],
    },
    {
      title: "Active subscriptions by plan on May 1",
      sql: `SELECT p.name AS plan, p.monthly_price,
       COUNT(s.id)::int AS active,
       p.monthly_price * COUNT(s.id) AS monthly_value
FROM public.plans p
LEFT JOIN public.subscriptions s
  ON s.plan_id = p.id
 AND s.started_on <= DATE '2024-05-01'
 AND (s.ended_on IS NULL OR s.ended_on > DATE '2024-05-01')
GROUP BY p.id
ORDER BY p.id;`,
      check:
        "28 Solo, 27 Team and 25 Studio subscriptions are active. Their monthly prices total 3,652.75.",
      rows: 3,
      v2: {
        rows: 6,
        check:
          "The three original plans had 80 active subscriptions on May 1, 2024. The newer plans had none.",
      },
      first: ["Solo", "12.50", 28, "350.00"],
    },
    {
      title: "Churn in the first two months",
      sql: `WITH cohorts AS (
    SELECT date_trunc('month', started_on)::date AS cohort,
           ended_on <= started_on + INTERVAL '2 months' AS ended_early
    FROM public.subscriptions
)
SELECT cohort, COUNT(*)::int AS started,
       COUNT(*) FILTER (WHERE ended_early)::int AS churned,
       ROUND(100.0 * COUNT(*) FILTER (WHERE ended_early)
             / COUNT(*), 2) AS churn_pct
FROM cohorts
GROUP BY cohort
ORDER BY cohort;`,
      check:
        "Each cohort has 32 starts. In March’s cohort, 16 ended by the two-month anniversary, a 50% churn rate.",
      rows: 3,
      v2: {
        rows: 9,
        check:
          "March 2024 had 16 early cancellations out of 32 starts. Each 2025 cohort had 5 out of 50.",
      },
      first: ["2024-01-01", 32, 0, "0.00"],
    },
    {
      title: "Reconcile split captures",
      sql: `SELECT i.id AS invoice, i.amount AS billed,
       COUNT(*)::int AS captures, SUM(p.amount) AS collected,
       i.amount - SUM(p.amount) AS balance
FROM public.invoices i
JOIN public.payments p ON p.invoice_id = i.id
WHERE p.status = 'captured'
GROUP BY i.id
HAVING COUNT(*) > 1
ORDER BY i.id;`,
      check:
        "All 25 split invoices have two captures and zero balance. Invoice 13 collected 39.00.",
      rows: 25,
      v2: {
        rows: 187,
        check:
          "All 187 split invoices have two captures and no balance. Invoice 13 collected 39.00.",
      },
      first: [13, "39.00", 2, "39.00", "0.00"],
    },
    {
      title: "Payments recovered after a failure",
      sql: `SELECT p.invoice_id, SUM(p.amount) AS recovered
FROM public.payments p
WHERE p.status = 'captured'
  AND EXISTS (
    SELECT 1 FROM public.payments f
    WHERE f.invoice_id = p.invoice_id AND f.status = 'failed'
      AND f.attempted_on < p.attempted_on
  )
GROUP BY p.invoice_id
ORDER BY p.invoice_id;`,
      check: "46 invoices recovered. Invoice 7 collected 12.50.",
      rows: 46,
      v2: {
        rows: 208,
        check: "208 invoices recovered. Invoice 7 collected 12.50.",
      },
      first: [7, "12.50"],
    },
    {
      title: "Reconcile all 352 invoices",
      sql: `WITH paid AS (
    SELECT invoice_id, SUM(amount) AS total
    FROM public.payments
    WHERE status = 'captured'
    GROUP BY invoice_id
)
SELECT COUNT(*)::int AS invoices, SUM(i.amount) AS billed,
       SUM(COALESCE(p.total, 0)) AS collected,
       SUM(i.amount - COALESCE(p.total, 0)) AS outstanding
FROM public.invoices i
LEFT JOIN paid p ON p.invoice_id = i.id;`,
      check:
        "16,103.90 billed, 14,637.50 captured and 1,466.40 outstanding. Each bill counts once.",
      rows: 1,
      v2: {
        rows: 1,
        title: "Reconcile all 1,972 invoices",
        check:
          "128,688.50 billed, 115,963.64 captured and 12,724.86 outstanding. Each invoice counts once.",
        first: [1972, "128688.50", "115963.64", "12724.86"],
      },
      first: [352, "16103.90", "14637.50", "1466.40"],
    },
    {
      title: "Customers who never subscribed",
      sql: `SELECT c.region, COUNT(*)::int AS customers
FROM public.customers c
LEFT JOIN public.subscriptions s ON s.customer_id = c.id
WHERE s.id IS NULL
GROUP BY c.region
ORDER BY c.region;`,
      check: "Six customers in each of the four regions have no subscription.",
      rows: 4,
      v2: {
        rows: 6,
        check:
          "84 customers across six regions never subscribed, including 10 in Central.",
        first: ["Central", 10],
      },
      first: ["East", 6],
    },
  ],
  ecommerce: [
    {
      title: "Products out of stock",
      sql: `SELECT p.name, p.price, i.on_hand
FROM public.products p
JOIN public.inventory i ON i.product_id = p.id
WHERE i.on_hand = 0
ORDER BY p.price DESC, p.id;`,
      check: "Product 90 is the most expensive item with no stock.",
      rows: 6,
      v2: { rows: 16 },
      first: ["Product 90", "292.50", 0],
    },
    {
      title: "Orders without a payment",
      sql: `SELECT o.id, o.placed_on
FROM public.orders o
LEFT JOIN public.payments p ON p.order_id = o.id
WHERE p.id IS NULL
ORDER BY o.id;`,
      check: "Order 1 is the earliest order with no payment record.",
      rows: 130,
      v2: { rows: 190 },
      first: [1, "2025-01-02"],
    },
  ],
  banking: [
    {
      title: "Branch account balances",
      sql: `SELECT b.name, COUNT(a.id)::int AS accounts,
       SUM(a.balance) AS balance
FROM public.branches b
JOIN public.accounts a ON a.branch_id = b.id
GROUP BY b.id, b.name
ORDER BY b.id;`,
      check: "Branch 1 has 13 accounts. The sum is based on stored balances.",
      rows: 6,
      v2: { rows: 12 },
      first: ["Branch 1", 13, "57521.10"],
    },
    {
      title: "Ledger activity by day",
      sql: `SELECT posted_on, COUNT(*)::int AS entries
FROM public.transactions
GROUP BY posted_on
ORDER BY posted_on;`,
      check: "Each day has 8 entries, beginning January 1, 2025.",
      rows: 45,
      v2: {
        rows: 183,
        check: "183 days have activity. January 1, 2025 has eight entries.",
      },
      first: ["2025-01-01", 8],
    },
  ],
  education: [
    {
      title: "Top exam scores",
      sql: `SELECT s.name, r.exam_id, r.marks
FROM public.students s
JOIN public.results r ON r.student_id = s.id
WHERE r.marks = 100
ORDER BY r.id;`,
      check: "Student 66 is the first of three perfect scores.",
      rows: 3,
      v2: { rows: 27, check: "Student 66 is the first of 27 perfect scores." },
      first: ["Student 66", 18, 100],
    },
    {
      title: "Courses by department",
      sql: `SELECT d.name, COUNT(c.id)::int AS courses
FROM public.departments d
JOIN public.teachers t ON t.department_id = d.id
JOIN public.courses c ON c.teacher_id = t.id
GROUP BY d.id, d.name
ORDER BY d.id;`,
      check: "Each department offers 3 courses.",
      rows: 8,
      v2: {
        rows: 12,
        check:
          "Eight departments offer three courses each, and four offer six each.",
      },
      first: ["Department 1", 3],
    },
  ],
  healthcare: [
    {
      title: "Invoices awaiting payment",
      sql: `SELECT i.id, i.amount
FROM public.invoices i
LEFT JOIN public.payments p ON p.invoice_id = i.id
WHERE p.id IS NULL
ORDER BY i.id;`,
      check: "Invoice 58 is the first with no matching payment.",
      rows: 28,
      v2: { rows: 112 },
      first: [58, "1052.70"],
    },
    {
      title: "Visits per patient",
      sql: `SELECT p.alias, COUNT(a.id)::int AS visits
FROM public.patients p
LEFT JOIN public.appointments a ON a.patient_id = p.id
GROUP BY p.id, p.alias
ORDER BY p.id;`,
      check: "Each synthetic patient has 2 visits.",
      rows: 80,
      v2: {
        rows: 260,
        check: "12 patients have no visits. The other 248 have two or three.",
      },
      first: ["Synthetic patient 1", 2],
    },
  ],
  "software-qa": [
    {
      title: "Failures awaiting triage",
      sql: `SELECT r.id, r.case_id
FROM public.test_results r
LEFT JOIN public.defects d ON d.result_id = r.id
WHERE NOT r.passed AND d.id IS NULL
ORDER BY r.id;`,
      check: "Result 104 is the first failure without a defect.",
      rows: 50,
      v2: { rows: 114 },
      first: [104, 5],
    },
    {
      title: "Duplicate email addresses",
      sql: `SELECT LOWER(TRIM(email)) AS address, COUNT(*)::int AS copies
FROM public.customer_staging
WHERE email IS NOT NULL
GROUP BY LOWER(TRIM(email))
HAVING COUNT(*) > 1
ORDER BY address;`,
      check: "Two records share duplicate@example.test after normalization.",
      rows: 1,
      v2: { rows: 9, check: "Nine normalized addresses appear twice each." },
      first: ["duplicate@example.test", 2],
    },
  ],
};
export function examplesFor(dataset: DatasetId, version: number) {
  return examples[dataset]
    .filter((entry) => (entry.minVersion ?? 1) <= version)
    .map(({ v2, ...entry }) =>
      version === 2 && v2 ? { ...entry, ...v2 } : entry,
    );
}
