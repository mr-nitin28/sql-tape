import type { Task } from "./patterns";

export const cases: Task[] = [
  [
    "Unpaid loan principal",
    "For loans still owed money return loan ID and principal less all repayments. Include loans with no repayments.",
    `SELECT
  l.id,
  l.principal - COALESCE(SUM(r.amount), 0) AS remaining
FROM loans l
  LEFT JOIN repayments r ON r.loan_id = l.id
GROUP BY l.id
HAVING l.principal > COALESCE(SUM(r.amount), 0)
ORDER BY 1`,
    "Treat missing repayment totals as zero.",
    "A left join retains unpaid loans. HAVING compares the principal with the sum only after all installments have been included.",
  ],
  [
    "Reconcile the ledger",
    "For every account where the stored balance differs from the sum of signed transactions return account ID and stored balance minus that sum. Assume zero if there are no entries.",
    `SELECT
  a.id,
  a.balance - COALESCE(SUM(t.amount), 0) AS gap
FROM accounts a
  LEFT JOIN transactions t ON t.account_id = a.id
GROUP BY a.id
HAVING a.balance <> COALESCE(SUM(t.amount), 0)
ORDER BY 1`,
    "Aggregate by account before comparing the two numbers.",
    "Earlier sample ledgers may omit opening amounts. Preserving debit signs exposes each difference.",
  ],
  [
    "Debit and credit totals",
    "For every account with transactions return account ID, positive credit total and absolute value of total debits. Use zero for a missing direction.",
    `SELECT
  account_id,
  SUM(GREATEST(amount, 0)) AS credit,
  - SUM(LEAST(amount, 0)) AS debit
FROM transactions
GROUP BY account_id
ORDER BY 1`,
    "Split the sign before summing.",
    "GREATEST clips negative amounts at zero. Negating the sum of negative values reports debit volume as positive.",
  ],
  [
    "Cross-branch customers",
    "Return customer ID and number of distinct branches for customers whose accounts span at least two branches.",
    `SELECT
  customer_id,
  COUNT(DISTINCT branch_id) AS branches
FROM accounts
GROUP BY customer_id
HAVING COUNT(DISTINCT branch_id) > 1
ORDER BY 1`,
    "Count distinct branches, even when multiple accounts exist at one branch.",
    "The distinct count measures coverage. HAVING eliminates customers served by only one branch.",
  ],
  [
    "Loan exposure by customer",
    "For every borrower return customer ID, total original principal and total stored account balances. Include zero balances for borrowers without accounts.",
    `WITH
  debt AS (
    SELECT
      customer_id,
      SUM(principal) AS principal
    FROM loans
    GROUP BY customer_id
  ),
  cash AS (
    SELECT
      customer_id,
      SUM(balance) AS balance
    FROM accounts
    GROUP BY customer_id
  )
SELECT
  d.customer_id,
  d.principal,
  COALESCE(c.balance, 0) AS balance
FROM debt d
  LEFT JOIN cash c USING (customer_id)
ORDER BY 1`,
    "Sum loans and accounts in separate grouped queries.",
    "Joining the raw tables would repeat principal for every account. Each summary here contributes one row per borrower.",
  ],
  [
    "Account types by branch",
    "Return each observed branch name and account type name pair with account count and mean balance rounded to two decimals.",
    `SELECT
  b.name AS branch,
  t.name AS account_type,
  COUNT(*) AS n,
  ROUND(AVG(a.balance), 2) AS mean
FROM accounts a
  JOIN branches b ON b.id = a.branch_id
  JOIN account_types t ON t.id = a.type_id
GROUP BY b.name,
  t.name
ORDER BY 1,
  2`,
    "Resolve both descriptive names before grouping.",
    "Accounts link to two independent lookup tables. The pair of names defines the grain of the report.",
  ],
  [
    "Same-day ledger activity",
    "For each account and posting date with at least two transactions return account ID, date, number of entries and net movement.",
    `SELECT
  account_id,
  posted_on,
  COUNT(*) AS n,
  SUM(amount) AS net
FROM transactions
GROUP BY account_id,
  posted_on
HAVING COUNT(*) >= 2
ORDER BY 1,
  2`,
    "Group by the account and the date together.",
    "Counting and summing within that pair isolates busy days without mixing accounts.",
  ],
  [
    "Fully repaid loans",
    "Return customer ID and number of loans whose repayment total equals the original principal. Omit customers with none.",
    `WITH
  settled AS (
    SELECT
      l.id,
      l.customer_id
    FROM loans l
      JOIN repayments r ON r.loan_id = l.id
    GROUP BY l.id
    HAVING SUM(r.amount) = l.principal
  )
SELECT
  customer_id,
  COUNT(*) AS settled
FROM settled
GROUP BY customer_id
ORDER BY 1`,
    "Identify paid-off loans before grouping by borrower.",
    "Checking each loan independently prevents one overpayment from offsetting another loan's shortfall.",
  ],
  [
    "Largest withdrawal per branch",
    "Return branch ID, transaction ID and positive withdrawal size for the largest debit at each branch with a debit. Prefer the smallest transaction ID for ties.",
    `SELECT DISTINCT
  ON (a.branch_id) a.branch_id,
  t.id,
  - t.amount AS size
FROM transactions t
  JOIN accounts a ON a.id = t.account_id
WHERE t.amount < 0
ORDER BY a.branch_id,
  t.amount,
  t.id`,
    "The largest withdrawal is the most negative entry.",
    "Sorting signed amounts ascending brings the largest debit first. Negate only the reported value.",
  ],
  [
    "Customers with dormant loans",
    "For each customer with any loan that has never had a repayment return customer ID, count of those loans and their total principal.",
    `SELECT
  l.customer_id,
  COUNT(*) AS loans,
  SUM(l.principal) AS principal
FROM loans l
WHERE NOT EXISTS (
    SELECT 1 FROM repayments r
    WHERE r.loan_id = l.id
  )
GROUP BY l.customer_id
ORDER BY 1`,
    "Test repayment existence at loan level.",
    "An installment against another loan of the same borrower cannot disqualify a loan that has received no payments.",
  ],
  [
    "Credit low-balance accounts",
    "Add 25 to balances strictly below the original branch average. Return account ID and resulting balance.",
    `UPDATE accounts a
SET balance = balance + 25
WHERE balance < (
    SELECT
      AVG(b.balance)
    FROM accounts b
    WHERE b.branch_id = a.branch_id
  )
RETURNING id,
  balance`,
    "Correlate the average to each branch ID.",
    "The statement compares balances against their own original branch benchmark before adding a flat credit.",
  ],
  [
    "Reduce untouched principal",
    "Reduce principal on loans with no repayments by 2%, rounded to cents. Return loan ID and revised principal.",
    `UPDATE loans l
SET principal = ROUND(principal * 0.98, 2)
WHERE NOT EXISTS (
    SELECT 1 FROM repayments r
    WHERE r.loan_id = l.id
  )
RETURNING id,
  principal`,
    "Protect loans with installment history using an anti-join.",
    "NOT EXISTS applies the reduction once to each untouched loan while preserving partially and fully paid contracts.",
  ],
  [
    "Clean small same-day entries",
    "Delete transactions with absolute amount under 15 only if the same account has another transaction on that date. Return deleted ID and account ID.",
    `DELETE FROM transactions t
WHERE ABS(amount) < 15
  AND EXISTS (
    SELECT 1 FROM transactions x
    WHERE x.account_id = t.account_id
      AND x.posted_on = t.posted_on
      AND x.id <> t.id
  )
RETURNING id,
  account_id`,
    "Exclude the target ID in the matching subquery.",
    "The self-correlation requires a different row on the same account and day. Absolute value applies the threshold to both directions.",
  ],
  [
    "Create a branch benchmark",
    "Insert one branch named after the branch with the largest sum of balances plus the suffix ' Annex'. Break ties by lowest branch ID. Use maximum existing branch ID plus one. Return new ID and name.",
    `INSERT INTO branches (id, name)
SELECT
  (
    SELECT
      MAX(id) + 1
    FROM branches
  ),
  b.name || ' Annex'
FROM branches b
  JOIN accounts a ON a.branch_id = b.id
GROUP BY b.id
ORDER BY SUM(a.balance) DESC,
  b.id
LIMIT 1
RETURNING id,
  name`,
    "Choose the winning branch with a grouped, ordered SELECT.",
    "The scalar maximum reserves a fresh ID within this isolated exercise. LIMIT applies after ranking branch totals.",
  ],
];
