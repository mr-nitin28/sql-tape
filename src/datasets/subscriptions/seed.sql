INSERT INTO plans VALUES (1,'Solo',12.50), (2,'Team',39.00), (3,'Studio',89.99);

INSERT INTO customers
SELECT n, (ARRAY['North','South','East','West'])[(n - 1) % 4 + 1],
       (DATE '2023-12-01' + ((n - 1) % 3) * INTERVAL '1 month')::date + n % 26
FROM generate_series(1,120) n;

INSERT INTO subscriptions
SELECT id, id, 1 + ((id - 1) / 3) % 3, start_date,
       CASE WHEN id % 6 = 0 THEN start_date + INTERVAL '2 months' END
FROM (SELECT id, date_trunc('month', signed_up) + INTERVAL '1 month' AS start_date
      FROM customers WHERE id <= 96) c;

INSERT INTO invoices
SELECT row_number() OVER (ORDER BY s.id, m), s.id,
       s.started_on + m * INTERVAL '1 month', p.monthly_price
FROM subscriptions s JOIN plans p ON p.id = s.plan_id
CROSS JOIN generate_series(0,3) m
WHERE s.ended_on IS NULL OR s.started_on + m * INTERVAL '1 month' < s.ended_on;

-- A failed attempt never counts as revenue. Every eleventh invoice is unpaid.
INSERT INTO payments
SELECT id * 10, id, issued_on, amount, 'failed' FROM invoices WHERE id % 7 = 0;
INSERT INTO payments
SELECT id * 10 + 1, id, issued_on + 1,
       CASE WHEN id % 13 = 0 THEN trunc(amount / 2, 2) ELSE amount END, 'captured'
FROM invoices WHERE id % 11 <> 0;
INSERT INTO payments
SELECT id * 10 + 2, id, issued_on + 2, amount - trunc(amount / 2, 2), 'captured'
FROM invoices WHERE id % 11 <> 0 AND id % 13 = 0;
