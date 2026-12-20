INSERT INTO public.branches (id, name)
VALUES (10001,'Riverside'), (10002,'Central Market'), (10003,'Old Town'),
       (10004,'Lakeside'), (10005,'West Park'), (10006,'Station Road');
INSERT INTO public.account_types (id, name)
VALUES (10001,'Savings'), (10002,'Current'), (10003,'Payroll');
INSERT INTO public.customers (id, name)
SELECT 10000 + n, 'Member ' || lpad(n::text, 3, '0') FROM generate_series(1, 180) n;

-- The twelve entries per new account include an opening credit and paired dates.
-- Their sum is the closing balance. No old account is rebalanced.
WITH ledger AS (
  SELECT n, k, CASE WHEN k = 0 THEN 1000 + n * 5.25
    WHEN k IN (3,7,11) THEN 450 + n % 37
    ELSE -(5.75 + (n * 11 + k * 17) % 140) END AS amount
  FROM generate_series(1, 240) n CROSS JOIN generate_series(0, 11) k
), added AS (
  INSERT INTO public.accounts (id, customer_id, branch_id, type_id, balance)
  SELECT 10000 + n, 10001 + (n - 1) % 180, 10001 + n % 6, 10001 + ((n - 1) / 6) % 3, SUM(amount)
  FROM ledger GROUP BY n RETURNING id
)
INSERT INTO public.transactions (id, account_id, amount, posted_on)
SELECT 10001 + (n - 1) * 12 + k, a.id, l.amount, DATE '2025-04-01' + (n % 23) + (k / 2) * 30
FROM ledger l JOIN added a ON a.id = 10000 + l.n;

INSERT INTO public.loans (id, customer_id, principal)
SELECT 10000 + n, 10001 + (n * 13) % 180, 600 * (2 + n % 19)
FROM generate_series(1, 90) n;

-- New loans are untouched, partially repaid or paid off in six equal installments.
INSERT INTO public.repayments (id, loan_id, amount)
SELECT 10000 + (id - 10001) * 6 + k, id, principal / 6
FROM public.loans CROSS JOIN generate_series(1, 6) k
WHERE id BETWEEN 10001 AND 10090
  AND k <= CASE (id - 10000) % 5 WHEN 0 THEN 0 WHEN 1 THEN 6 ELSE 3 END;
