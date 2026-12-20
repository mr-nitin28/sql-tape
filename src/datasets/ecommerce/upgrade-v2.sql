-- A second season with named product families and repeat customers.
INSERT INTO public.customers (id, name)
SELECT 10000 + n, 'Member ' || lpad(n::text, 3, '0') FROM generate_series(1, 180) n;

INSERT INTO public.addresses (id, customer_id, city)
SELECT 10000 + n, 10000 + n, (ARRAY['Mumbai','Delhi','Kochi','Pune','Chennai','Jaipur','Surat'])[1 + n % 7]
FROM generate_series(1, 180) n;

INSERT INTO public.categories (id, name)
VALUES (10001,'Travel'), (10002,'Audio'), (10003,'Kitchen'),
       (10004,'Stationery'), (10005,'Fitness'), (10006,'Lighting');

INSERT INTO public.products (id, category_id, name, price)
SELECT 10000 + n, 10001 + (n - 1) % 6,
       (ARRAY['Daypack','Headphones','Coffee press','Notebook','Yoga mat','Desk lamp'])[1 + (n - 1) % 6]
         || ' ' || (1 + (n - 1) / 6), 8.99 + (n * 37) % 225
FROM generate_series(1, 120) n;

INSERT INTO public.inventory (id, product_id, on_hand)
SELECT 10000 + n, 10000 + n, CASE WHEN n % 11 = 0 THEN 0 ELSE 1 + (n * 7) % 48 END
FROM generate_series(1, 120) n;

INSERT INTO public.orders (id, customer_id, placed_on)
SELECT 10000 + n, 10001 + (n * 17) % 160, DATE '2025-09-01' + (n - 1) / 3
FROM generate_series(1, 480) n;

INSERT INTO public.order_items (id, order_id, product_id, quantity)
SELECT 10001 + 3 * (n - 1) + k, 10000 + n, 10001 + (n * 13 + k * 31) % 120, 1 + (n + k) % 4
FROM generate_series(1, 480) n CROSS JOIN generate_series(0, 2) k;

-- Only paid orders ship. Some paid orders still await dispatch.
INSERT INTO public.payments (id, order_id, amount)
SELECT i.order_id, i.order_id, SUM(i.quantity * p.price)
FROM public.order_items i JOIN public.products p ON p.id = i.product_id
WHERE i.id BETWEEN 10001 AND 11440 AND (i.order_id - 10000) % 8 <> 0
GROUP BY i.order_id;

INSERT INTO public.shipments (id, order_id, shipped_on)
SELECT id, id, placed_on + 1 + id % 5 FROM public.orders
WHERE id BETWEEN 10001 AND 10480 AND (id - 10000) % 8 BETWEEN 1 AND 6;

INSERT INTO public.returns (id, item_id, reason)
SELECT 10001 + n, 10001 + n * 36, (ARRAY['Damaged','Changed mind','Wrong item'])[1 + n % 3]
FROM generate_series(0, 39) n;
