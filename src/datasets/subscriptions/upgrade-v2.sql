-- New 2025 cohorts only. IDs in this expansion are independent of earlier rows.
INSERT INTO public.plans (id, name, monthly_price)
VALUES (10001, 'Launch', 19.00), (10002, 'Growth', 59.50), (10003, 'Scale', 129.99);

INSERT INTO public.customers (id, region, signed_up)
SELECT 10000 + n, (ARRAY['North','South','East','West','Central','Coastal'])[1 + (n * 5) % 6],
       (DATE '2024-12-01' + ((n - 1) / 50) * INTERVAL '1 month')::date + (n * 11) % 27
FROM generate_series(1, 360) n;

INSERT INTO public.subscriptions (id, customer_id, plan_id, started_on, ended_on)
SELECT 10000 + n, 10000 + n, 10001 + n % 3, start_date,
       CASE n % 10 WHEN 0 THEN start_date + INTERVAL '2 months'
                   WHEN 3 THEN start_date + INTERVAL '4 months' END
FROM (SELECT n, DATE '2025-01-01' + ((n - 1) / 50) * INTERVAL '1 month' AS start_date
      FROM generate_series(1, 300) n) cohort;

INSERT INTO public.invoices (id, subscription_id, issued_on, amount)
SELECT 10000 + row_number() OVER (ORDER BY s.id, m), s.id,
       s.started_on + m * INTERVAL '1 month', p.monthly_price
FROM public.subscriptions s JOIN public.plans p ON p.id = s.plan_id
CROSS JOIN generate_series(0, 5) m
WHERE s.id BETWEEN 10001 AND 10300
  AND (s.ended_on IS NULL OR s.started_on + m * INTERVAL '1 month' < s.ended_on);

-- A failed attempt can precede either a single capture or two installments.
WITH bills AS (
  SELECT id, id - 10000 AS n, issued_on, amount
  FROM public.invoices WHERE id BETWEEN 10001 AND 11620
)
INSERT INTO public.payments (id, invoice_id, attempted_on, amount, status)
SELECT 10000 + 3 * n - 2, id, issued_on, amount, 'failed'
FROM bills WHERE n % 8 = 0
UNION ALL
SELECT 10000 + 3 * n - 1, id, issued_on + 1,
       CASE WHEN n % 9 = 0 THEN trunc(amount / 3, 2) ELSE amount END, 'captured'
FROM bills WHERE n % 10 <> 0
UNION ALL
SELECT 10000 + 3 * n, id, issued_on + 3, amount - trunc(amount / 3, 2), 'captured'
FROM bills WHERE n % 10 <> 0 AND n % 9 = 0;
