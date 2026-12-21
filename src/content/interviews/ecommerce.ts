import type { Task } from "./patterns";

export const cases: Task[] = [
  [
    "Order values before returns",
    "For each order with items return order ID, total quantity and total list value. Use product prices and ignore returns.",
    `SELECT
  i.order_id,
  SUM(i.quantity) AS units,
  SUM(i.quantity * p.price) AS value
FROM order_items i
  JOIN products p ON p.id = i.product_id
GROUP BY i.order_id
ORDER BY 1`,
    "Extend each price by the item quantity before summing.",
    "A basket can contain different prices. Summing line amounts preserves the contribution of each item.",
  ],
  [
    "Paid orders awaiting dispatch",
    "Return order ID and total paid for orders with payments and no shipment.",
    `SELECT
  p.order_id,
  SUM(p.amount) AS paid
FROM payments p
WHERE NOT EXISTS (
    SELECT 1 FROM shipments s
    WHERE s.order_id = p.order_id
  )
GROUP BY p.order_id
ORDER BY 1`,
    "Exclude matching shipments with a correlated subquery.",
    "Payment rows define eligibility. The anti-join removes dispatched orders without multiplying payment totals.",
  ],
  [
    "Dispatch delay by month",
    "For each order month with shipments, return month start as a date and average days from order to first shipment rounded to two decimals.",
    `SELECT
  DATE_TRUNC('month', o.placed_on)::date AS month,
  ROUND(AVG(s.first_day - o.placed_on), 2) AS days
FROM orders o
  JOIN (
    SELECT
      order_id,
      MIN(shipped_on) AS first_day
    FROM shipments
    GROUP BY order_id
  ) s ON s.order_id = o.id
GROUP BY 1
ORDER BY 1`,
    "Reduce shipments to the first date per order.",
    "An order with multiple shipments contributes just one delay to its placement month.",
  ],
  [
    "Stock value by category",
    "For each category return its name, total units on hand and their value at current prices. Use zeros for missing stock.",
    `SELECT
  c.name,
  COALESCE(SUM(i.on_hand), 0) AS units,
  COALESCE(SUM(i.on_hand * p.price), 0) AS value
FROM categories c
  LEFT JOIN products p ON p.category_id = c.id
  LEFT JOIN inventory i ON i.product_id = p.id
GROUP BY c.id
ORDER BY c.id`,
    "Start from categories and keep both joins optional.",
    "Extending each product price by inventory quantity avoids attributing one item's price to the entire category.",
  ],
  [
    "Returns by reason",
    "Return reason, distinct order count and total returned units for each reason. Treat each return as the full quantity of the linked line.",
    `SELECT
  r.reason,
  COUNT(DISTINCT i.order_id) AS orders,
  SUM(i.quantity) AS units
FROM returns r
  JOIN order_items i ON i.id = r.item_id
GROUP BY r.reason
ORDER BY 1`,
    "Look up both order and quantity through order_items.",
    "Counting distinct orders measures affected baskets while the sum counts all linked units.",
  ],
  [
    "Unconverted shoppers by city",
    "Count distinct customers without orders by city. Show only cities with such customers and return city and count.",
    `SELECT
  a.city,
  COUNT(DISTINCT a.customer_id) AS shoppers
FROM addresses a
WHERE NOT EXISTS (
    SELECT 1 FROM orders o
    WHERE o.customer_id = a.customer_id
  )
GROUP BY a.city
ORDER BY 1`,
    "Find addresses whose customer has no order.",
    "Grouping by city and counting distinct IDs avoids counting multiple addresses within the same city.",
  ],
  [
    "Orders spanning categories",
    "Return order ID and distinct category count for baskets containing at least two categories.",
    `SELECT
  i.order_id,
  COUNT(DISTINCT p.category_id) AS categories
FROM order_items i
  JOIN products p ON p.id = i.product_id
GROUP BY i.order_id
HAVING COUNT(DISTINCT p.category_id) >= 2
ORDER BY 1`,
    "Use the product to identify each line's category.",
    "Distinct category IDs remove repeated products from the count. HAVING applies the minimum after grouping.",
  ],
  [
    "Best seller per category",
    "For each category with sales, return category ID, product ID and total ordered units for its highest-volume product. Prefer the smaller product ID in a tie.",
    `SELECT DISTINCT
  ON (p.category_id) p.category_id,
  p.id,
  SUM(i.quantity) AS units
FROM products p
  JOIN order_items i ON i.product_id = p.id
GROUP BY p.id
ORDER BY p.category_id,
  units DESC,
  p.id`,
    "Aggregate units per product before selecting a category leader.",
    "A product can occur across many orders. Sorting these totals puts the preferred product first in each category.",
  ],
  [
    "Repeat order interval",
    "For each customer with two or more orders, return customer ID and days between their first and second orders. Break date ties by order ID.",
    `WITH
  ranked AS (
    SELECT
      customer_id,
      placed_on,
      ROW_NUMBER() OVER w AS pos,
      LAG(placed_on) OVER w AS prior
    FROM orders
    WINDOW
      w AS (
        PARTITION BY
          customer_id
        ORDER BY placed_on,
          id
      )
  )
SELECT
  customer_id,
  placed_on - prior AS days
FROM ranked
WHERE pos = 2
ORDER BY 1`,
    "Use the same window for sequence number and previous date.",
    "Filtering to position two compares the first two orders and excludes customers with just one order.",
  ],
  [
    "Historical sales for sold-out items",
    "List product ID and total quantity ordered for products that have an inventory row showing zero units and at least one order item.",
    `SELECT
  i.product_id,
  SUM(i.quantity) AS ordered
FROM order_items i
WHERE EXISTS (
    SELECT 1 FROM inventory s
    WHERE s.product_id = i.product_id
      AND s.on_hand = 0
  )
GROUP BY i.product_id
ORDER BY 1`,
    "Use an existence check on inventory.",
    "The item table supplies historical demand. Testing stock through EXISTS avoids multiplying the ordered quantity.",
  ],
  [
    "Replenish low inventory",
    "For inventory rows with fewer than five units and at least one order item for that product, add ten units. Return inventory ID and new quantity.",
    `UPDATE inventory i
SET on_hand = on_hand + 10
WHERE on_hand < 5
  AND EXISTS (
    SELECT 1 FROM order_items o
    WHERE o.product_id = i.product_id
  )
RETURNING id,
  on_hand`,
    "Use a correlated check for a sale.",
    "The stock threshold restricts the target. An existence test adds ten only once even for products sold many times.",
  ],
  [
    "Category markdown",
    "Reduce prices strictly above the mean within their category by 10%, rounded to cents. Return product ID and new price.",
    `UPDATE products p
SET price = ROUND(price * 0.9, 2)
WHERE price > (
    SELECT
      AVG(q.price)
    FROM products q
    WHERE q.category_id = p.category_id
  )
RETURNING id,
  price`,
    "Compare against the current product's category.",
    "The correlated aggregate reads the original category prices for all targets. Rounding preserves monetary precision.",
  ],
  [
    "Remove unused addresses",
    "Delete addresses of customers with no orders. Return address ID and customer ID.",
    `DELETE FROM addresses a
WHERE NOT EXISTS (
    SELECT 1 FROM orders o
    WHERE o.customer_id = a.customer_id
  )
RETURNING id,
  customer_id`,
    "Check the customer key rather than the address key.",
    "NOT EXISTS keeps every address for customers with at least one order. The delete affects only addresses.",
  ],
  [
    "Register a sample purchase",
    "Insert one order for the customer with the most orders, breaking ties by smallest customer ID. Use the next ID and one day after the latest order across the table. Return all three columns in schema order.",
    `INSERT INTO orders (id, customer_id, placed_on)
SELECT
  MAX(id) + 1,
  (
    SELECT
      customer_id
    FROM orders
    GROUP BY customer_id
    ORDER BY COUNT(*) DESC,
      customer_id
    LIMIT 1
  ),
  MAX(placed_on) + 1
FROM orders
RETURNING id,
  customer_id,
  placed_on`,
    "Select the winning customer independently from global maxima.",
    "The grouped subquery identifies the shopper. The two global maxima prevent reusing an ID or backdating the order.",
  ],
];
