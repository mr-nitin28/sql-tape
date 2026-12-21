import type { Task } from "./patterns";

export const cases: Task[] = [
  [
    "Reconcile subscription invoices",
    "Return invoice ID, billed amount and outstanding balance for invoices with a nonzero balance. Subtract all captured payments and include any overpayments as negative balances.",
    `SELECT
  i.id,
  i.amount,
  i.amount - COALESCE(SUM(p.amount), 0) AS balance
FROM invoices i
  LEFT JOIN payments p ON p.invoice_id = i.id
  AND p.status = 'captured'
GROUP BY i.id
HAVING i.amount <> COALESCE(SUM(p.amount), 0)
ORDER BY i.id`,
    "Keep the status condition on the payment side of a left join.",
    "A failed charge contributes nothing. Summing captures at invoice level handles split payments and preserves bills without attempts.",
  ],
  [
    "Cancellations within two months",
    "By subscription start month, return month start as a date, total starts and count ending on or before their two-month anniversary.",
    `SELECT
  DATE_TRUNC('month', started_on)::date AS cohort,
  COUNT(*) AS starts,
  COUNT(*) FILTER (
    WHERE ended_on <= started_on + INTERVAL '2 months'
  ) AS churn
FROM subscriptions
GROUP BY 1
ORDER BY 1`,
    "Compare each end date with a calendar interval from its own start.",
    "An interval respects differing month lengths. A NULL end never satisfies the cancellation test.",
  ],
  [
    "Recovered payment attempts",
    "For each invoice with a successful capture strictly after a failed attempt, return invoice ID and earliest such capture date.",
    `SELECT
  p.invoice_id,
  MIN(p.attempted_on) AS recovered
FROM payments p
WHERE p.status = 'captured'
  AND EXISTS (
    SELECT 1 FROM payments f
    WHERE f.invoice_id = p.invoice_id
      AND f.status = 'failed'
      AND f.attempted_on < p.attempted_on
  )
GROUP BY p.invoice_id
ORDER BY 1`,
    "Use a correlated existence check for an earlier failure.",
    "Each eligible capture contributes once even if there were multiple retries. MIN finds the first recovery date.",
  ],
  [
    "Current monthly recurring value",
    "For every plan return its name, count of open subscriptions and their combined monthly list value. Open means ended_on is NULL. Keep unused plans.",
    `SELECT
  p.name,
  COUNT(s.id) AS active,
  p.monthly_price * COUNT(s.id) AS mrr
FROM plans p
  LEFT JOIN subscriptions s ON s.plan_id = p.id
  AND s.ended_on IS NULL
GROUP BY p.id
ORDER BY p.id`,
    "Count the joined subscription ID instead of the entire row.",
    "The left join retains all plans. One list price per active subscription measures recurring value independently of collections.",
  ],
  [
    "Regions without conversions",
    "Return region, customer count and number of customers with no subscription ever, including regions with no such customers.",
    `SELECT
  region,
  COUNT(*) AS customers,
  COUNT(*) FILTER (
    WHERE NOT EXISTS (
        SELECT 1 FROM subscriptions s
        WHERE s.customer_id = c.id
      )
  ) AS unconverted
FROM customers c
GROUP BY region
ORDER BY region`,
    "Start from customers and test for a missing subscription.",
    "The existence check preserves one vote per customer even if several contracts exist.",
  ],
  [
    "Split capture duration",
    "For invoices with at least two captures, show invoice ID, days between first and last capture and total captured amount.",
    `SELECT
  invoice_id,
  MAX(attempted_on) - MIN(attempted_on) AS days,
  SUM(amount) AS collected
FROM payments
WHERE status = 'captured'
GROUP BY invoice_id
HAVING COUNT(*) >= 2
ORDER BY 1`,
    "Filter to captures before counting attempts.",
    "Date subtraction measures the full collection interval. Failed attempts cannot move either endpoint.",
  ],
  [
    "Time from signup to start",
    "By region return region and average days between signup and the customer's first subscription, rounded to two decimals. Exclude customers who never subscribed.",
    `SELECT
  c.region,
  ROUND(AVG(s.first_day - c.signed_up), 2) AS mean_days
FROM customers c
  JOIN (
    SELECT
      customer_id,
      MIN(started_on) AS first_day
    FROM subscriptions
    GROUP BY customer_id
  ) s ON s.customer_id = c.id
GROUP BY c.region
ORDER BY 1`,
    "Reduce contracts to one start date per customer first.",
    "The grouped subquery prevents multiple contracts from overweighting a customer. The inner join omits nonconverters.",
  ],
  [
    "Last billing date before churn",
    "Return the subscription ID, final invoice date strictly before the end date and the remaining days until cancellation for each ended subscription with such a bill.",
    `SELECT
  s.id,
  MAX(i.issued_on) AS last_bill,
  s.ended_on - MAX(i.issued_on) AS remaining
FROM subscriptions s
  JOIN invoices i ON i.subscription_id = s.id
WHERE i.issued_on < s.ended_on
GROUP BY s.id
ORDER BY 1`,
    "Compare dates before finding the last invoice.",
    "A comparison to a NULL end date is unknown. MAX therefore acts only on eligible pre-cancellation bills.",
  ],
  [
    "Collection rate by plan",
    "Return plan name and captured payments as a percentage of billed amounts for each billed plan. Round to two decimals and keep bills with no captures.",
    `WITH
  received AS (
    SELECT
      invoice_id,
      SUM(amount) AS paid
    FROM payments
    WHERE status = 'captured'
    GROUP BY invoice_id
  )
SELECT
  p.name,
  ROUND(100 * SUM(COALESCE(r.paid, 0)) / SUM(i.amount), 2) AS pct
FROM plans p
  JOIN subscriptions s ON s.plan_id = p.id
  JOIN invoices i ON i.subscription_id = s.id
  LEFT JOIN received r ON r.invoice_id = i.id
GROUP BY p.id
ORDER BY p.id`,
    "Summarize payments per invoice before joining to billed amounts.",
    "Each invoice enters the denominator once. Adding its precomputed collection protects the rate from split captures.",
  ],
  [
    "Failed attempts with no recovery",
    "Return each invoice ID with at least one attempt but no captures, and the number of failed attempts.",
    `SELECT
  invoice_id,
  COUNT(*) AS failures
FROM payments
GROUP BY invoice_id
HAVING BOOL_AND(status = 'failed')
ORDER BY 1`,
    "Test whether every attempt in a group failed.",
    "Starting with payments excludes untouched invoices. BOOL_AND rules out groups containing a successful retry.",
  ],
  [
    "Adjust entry plan prices",
    "Increase monthly prices below the original average price by 5%, rounded to cents. Return plan ID and new price.",
    `UPDATE plans
SET monthly_price = ROUND(monthly_price * 1.05, 2)
WHERE monthly_price < (
    SELECT
      AVG(monthly_price)
    FROM plans
  )
RETURNING id,
  monthly_price`,
    "Use a scalar subquery for the benchmark.",
    "The statement reads the same original average for each candidate plan. Existing historical invoices keep their recorded amount.",
  ],
  [
    "Close older or unpaid contracts",
    "For open subscriptions with no captured payments on any invoice, or open subscriptions started before 2024-03-01, set the end to six months after the start. Return ID and end date.",
    `UPDATE subscriptions s
SET ended_on = started_on + INTERVAL '6 months'
WHERE ended_on IS NULL
  AND (
    started_on < DATE '2024-03-01'
    OR NOT EXISTS (
      SELECT 1 FROM invoices i
        JOIN payments p ON p.invoice_id = i.id
      WHERE i.subscription_id = s.id
        AND p.status = 'captured'
    )
  )
RETURNING id,
  ended_on`,
    "Group the two eligibility rules under the common open-contract check.",
    "NOT EXISTS searches across all bills for a successful payment. The shared end-date condition protects already closed subscriptions.",
  ],
  [
    "Clear resolved payment failures",
    "Delete failed attempts when the same invoice has a capture on a later date. Return the deleted payment ID and invoice ID.",
    `DELETE FROM payments f
WHERE f.status = 'failed'
  AND EXISTS (
    SELECT 1 FROM payments p
    WHERE p.invoice_id = f.invoice_id
      AND p.status = 'captured'
      AND p.attempted_on > f.attempted_on
  )
RETURNING id,
  invoice_id`,
    "Compare the target with a second alias of payments.",
    "The strict date comparison preserves unresolved failures. RETURNING reports only removed rows.",
  ],
  [
    "Add a benchmark plan",
    "Insert one plan called Benchmark using the next ID after the maximum and the mean existing monthly price rounded to cents. Return ID, name and price.",
    `INSERT INTO plans (id, name, monthly_price)
SELECT
  MAX(id) + 1,
  'Benchmark',
  ROUND(AVG(monthly_price), 2)
FROM plans
RETURNING id,
  name,
  monthly_price`,
    "An aggregate SELECT can supply a single new row.",
    "The aggregates derive both values from the practice data. The fixed name occupies the middle column.",
  ],
];
