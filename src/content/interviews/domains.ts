import type { DatasetId } from "../../datasets/manifests";

export type Lab = Exclude<DatasetId, "company" | "empty">;

// Each projection has a fixed grain. Templates supply the actual SQL, never
// extra views or tables that the learner would need to discover.
export type Domain = {
  id: Lab;
  parent: string;
  left: [string, string];
  right: [string, string];
  metric: string;
  segment: string;
  unit: string;
  pool: string;
  poolRule: string;
  cutoff: number;
  event: string;
  owner: string;
  amount: string;
  feed: string;
  feedRule: string;
  variation: string;
};

export const domains: Domain[] = [
  {
    id: "subscriptions",
    parent: "invoices",
    left: [
      "captures",
      "SELECT invoice_id FROM payments WHERE status = 'captured'",
    ],
    right: [
      "failures",
      "SELECT invoice_id FROM payments WHERE status = 'failed'",
    ],
    metric: "plan price",
    segment: "region",
    unit: "subscription",
    cutoff: 40,
    pool: `SELECT s.id, c.region AS segment, p.monthly_price AS value
  FROM subscriptions s
  JOIN customers c ON c.id = s.customer_id
  JOIN plans p ON p.id = s.plan_id`,
    poolRule:
      "Use one monthly plan price per subscription, including ended contracts. Group by the customer's region.",
    event: "capture",
    owner: "subscription",
    amount: "captured amount",
    feed: `SELECT p.id, i.subscription_id AS owner, p.attempted_on AS day, p.amount AS value
  FROM payments p JOIN invoices i ON i.id = p.invoice_id
  WHERE p.status = 'captured'`,
    feedRule:
      "Use captured payments only, dated by attempted_on. Keep split payments separate and take the subscription from invoices.",
    variation: `UPDATE plans SET name = 'Plus ' || id, monthly_price = monthly_price * 1.2 + id % 7;
  UPDATE customers SET region = 'Urban ' || (id % 4) WHERE id % 3 = 1;
  UPDATE payments SET attempted_on = attempted_on + (id % 13), amount = amount + 3.25,
    status = CASE WHEN id % 4 = 0 THEN 'failed' ELSE 'captured' END;
  DELETE FROM payments WHERE invoice_id % 7 = 0;
  UPDATE subscriptions SET ended_on = started_on + 35 WHERE id % 13 = 1;
  INSERT INTO invoices VALUES (24001,1,'2027-01-01',48);
  INSERT INTO payments VALUES (24001,24001,'2027-01-02',25,'captured'),(24002,24001,'2027-01-03',12,'failed');`,
  },
  {
    id: "ecommerce",
    parent: "orders",
    left: ["payments", "SELECT order_id FROM payments"],
    right: ["shipments", "SELECT order_id FROM shipments"],
    metric: "list price",
    segment: "category",
    unit: "product",
    cutoff: 100,
    pool: `SELECT p.id, c.name AS segment, p.price AS value
  FROM products p JOIN categories c ON c.id = p.category_id`,
    poolRule: "Use each product's price and the name of its matching category.",
    event: "order line",
    owner: "customer",
    amount: "line value",
    feed: `SELECT i.id, o.customer_id AS owner, o.placed_on AS day, i.quantity * p.price AS value
  FROM order_items i JOIN orders o ON o.id = i.order_id
  JOIN products p ON p.id = i.product_id`,
    feedRule:
      "Use each order item on its order date. Line value equals quantity times product price. Include unpaid orders and ignore returns.",
    variation: `UPDATE categories SET name = 'Retail ' || id WHERE id % 2 = 0;
  UPDATE products SET price = price * 1.15 + id % 13, category_id = 1 WHERE id % 5 = 0;
  UPDATE orders SET placed_on = placed_on + (id % 9);
  DELETE FROM shipments WHERE id % 3 = 0;
  DELETE FROM payments WHERE id % 4 = 1;
  UPDATE inventory SET on_hand = 0 WHERE id % 5 = 0;
  INSERT INTO customers VALUES (24001,'New shopper');
  INSERT INTO addresses VALUES (24001,24001,'New city');
  INSERT INTO orders VALUES (24001,24001,'2027-01-01');
  INSERT INTO order_items VALUES (24001,24001,1,20),(24002,24001,2,1);
  INSERT INTO customers VALUES (24002,'Visiting shopper');
  INSERT INTO addresses VALUES (24002,24002,'New city');
  INSERT INTO payments VALUES (24001,24001,50),(24002,24001,20);
  INSERT INTO shipments VALUES (24001,24001,'2027-01-03');
  INSERT INTO returns VALUES (24001,24001,'Damaged');`,
  },
  {
    id: "banking",
    parent: "customers",
    left: ["accounts", "SELECT customer_id FROM accounts"],
    right: ["loans", "SELECT customer_id FROM loans"],
    metric: "account balance",
    segment: "branch",
    unit: "account",
    cutoff: 3000,
    pool: `SELECT a.id, b.name AS segment, a.balance AS value
  FROM accounts a JOIN branches b ON b.id = a.branch_id`,
    poolRule:
      "Use stored account balances grouped by matching branch name. Keep multiple accounts for one customer separate.",
    event: "posting",
    owner: "account",
    amount: "signed amount",
    feed: `SELECT id, account_id AS owner, posted_on AS day, amount AS value
  FROM transactions`,
    feedRule:
      "Use transactions by posting date. Preserve the sign on debits and credits and include zero amounts.",
    variation: `UPDATE branches SET name = 'Metro ' || id WHERE id % 2 = 0;
  UPDATE accounts SET balance = balance + id % 61, branch_id = 2 WHERE id % 3 = 0;
  UPDATE transactions SET posted_on = posted_on + id % 9, amount = amount + id % 21;
  UPDATE loans SET principal = principal + 75 WHERE id % 5 = 0;
  DELETE FROM repayments WHERE id % 5 = 1;
  INSERT INTO customers VALUES (24001,'Member North'),(24002,'Member East');
  INSERT INTO accounts VALUES (24002,24002,2,2,122.35);
  INSERT INTO loans VALUES (24002,24002,500);
  INSERT INTO repayments VALUES (24001,24002,500);
  INSERT INTO accounts VALUES (24003,24002,2,2,133.35),(24004,24001,2,2,45);
  INSERT INTO customers VALUES (24003,'Member South');
  INSERT INTO accounts VALUES (24005,24003,1,1,100);
  INSERT INTO accounts VALUES (24001,24001,1,1,4123.45);
  INSERT INTO loans VALUES (24001,24001,10000);
  INSERT INTO transactions VALUES (24001,24001,189,'2027-01-01'),(24002,24001,-5,'2027-01-01');`,
  },
  {
    id: "education",
    parent: "students",
    left: ["enrollments", "SELECT student_id FROM enrollments"],
    right: [
      "scores of 85 or more",
      "SELECT student_id FROM results WHERE marks >= 85",
    ],
    metric: "exam score",
    segment: "course",
    unit: "result",
    cutoff: 75,
    pool: `SELECT r.id, c.title AS segment, r.marks AS value
  FROM results r JOIN exams e ON e.id = r.exam_id
  JOIN courses c ON c.id = e.course_id
  WHERE r.marks IS NOT NULL`,
    poolRule:
      "Use one non-null mark per result and group by the course title linked through exams. A zero is a recorded grade.",
    event: "graded result",
    owner: "student",
    amount: "mark",
    feed: `SELECT r.id, r.student_id AS owner, e.scheduled_on AS day, r.marks AS value
  FROM results r JOIN exams e ON e.id = r.exam_id
  WHERE r.marks IS NOT NULL`,
    feedRule:
      "Use each non-null result on its scheduled exam date. Keep zero marks.",
    variation: `UPDATE courses SET title = 'Seminar ' || id WHERE id % 2 = 0;
  UPDATE results SET marks = CASE WHEN id % 9 = 0 THEN NULL ELSE id % 101 END WHERE id % 3 <> 1;
  UPDATE exams SET scheduled_on = scheduled_on + id % 19;
  INSERT INTO students VALUES (24001,'Visiting learner','2026-08-01'),(24002,'Guest','2026-07-01');
  INSERT INTO enrollments VALUES (24001,24001,1),(24002,24002,2),(24003,24001,3),(24004,24001,4);
  INSERT INTO courses VALUES (24001,2,'New seminar');
  INSERT INTO exams VALUES (24001,1,'2027-01-01');
  INSERT INTO results VALUES (24001,24001,24001,67),(24002,24002,24001,71);`,
  },
  {
    id: "healthcare",
    parent: "appointments",
    left: ["treatments", "SELECT appointment_id FROM treatments"],
    right: ["invoices", "SELECT appointment_id FROM invoices"],
    metric: "visit charge",
    segment: "department",
    unit: "invoice",
    cutoff: 120,
    pool: `SELECT i.id, d.name AS segment, i.amount AS value
  FROM invoices i JOIN appointments a ON a.id = i.appointment_id
  JOIN doctors t ON t.id = a.doctor_id
  JOIN departments d ON d.id = t.department_id
  WHERE i.amount IS NOT NULL`,
    poolRule:
      "Use non-null invoice amounts grouped by the department name of the appointment's doctor. Ignore payments.",
    event: "bill",
    owner: "patient",
    amount: "invoice amount",
    feed: `SELECT i.id, a.patient_id AS owner, a.visit_date AS day, i.amount AS value
  FROM invoices i JOIN appointments a ON a.id = i.appointment_id
  WHERE i.amount IS NOT NULL`,
    feedRule:
      "Use each non-null invoice on its appointment's visit date. Include unpaid bills and ignore payments.",
    variation: `UPDATE departments SET name = 'Health ' || id WHERE id % 2 = 0;
  UPDATE invoices SET amount = amount + (id % 34) WHERE id % 2 = 0;
  UPDATE appointments SET visit_date = visit_date + id % 5;
  DELETE FROM payments WHERE id % 5 = 0;
  INSERT INTO patients VALUES (24001,'Guest');
  INSERT INTO appointments VALUES (24001,1,1,'2027-01-01'),(24002,2,2,'2027-01-02');
  INSERT INTO treatments VALUES (24002,24002,'Review');
  INSERT INTO treatments VALUES (24001,24001,'Training code 4');
  INSERT INTO invoices VALUES (24001,24001,2400.50);
  INSERT INTO payments VALUES (24001,24001,13);`,
  },
  {
    id: "software-qa",
    parent: "test_runs",
    left: ["passes", "SELECT run_id FROM test_results WHERE passed"],
    right: ["failures", "SELECT run_id FROM test_results WHERE NOT passed"],
    metric: "staged payment",
    segment: "tester",
    unit: "staging row",
    cutoff: 75,
    pool: `SELECT s.id, t.name AS segment, s.paid_amount AS value
  FROM customer_staging s JOIN testers t ON t.id = s.tester_id
  WHERE s.paid_amount IS NOT NULL`,
    poolRule:
      "Use paid_amount from customer_staging for rows with a known tester and non-null payment. Group by tester name, regardless of status.",
    event: "test run",
    owner: "tester",
    amount: "failure count",
    feed: `SELECT r.id, r.tester_id AS owner, b.built_on AS day,
    COUNT(t.id) FILTER (WHERE NOT t.passed) AS value
  FROM test_runs r JOIN builds b ON b.id = r.build_id
  LEFT JOIN test_results t ON t.run_id = r.id
  GROUP BY r.id, b.built_on`,
    feedRule:
      "Use each test run on its build date. Measure the number of failed test results per run, including runs with zero failures.",
    variation: `UPDATE testers SET name = 'Engineer ' || id WHERE id % 2 = 0;
  UPDATE customer_staging SET paid_amount = expected_amount + id % 5, tester_id = 1 WHERE id % 3 = 0;
  UPDATE builds SET built_on = built_on + id % 5;
  UPDATE test_results SET passed = NOT passed WHERE id % 7 = 1;
  INSERT INTO builds VALUES (24001,1,'2027-01-01');
  INSERT INTO test_runs VALUES (24001,24001,1),(24002,24001,2);
  UPDATE defects SET severity='low' WHERE id%5=0;
  INSERT INTO customer_staging VALUES (24002,'user@example.test','Visitor',32,30,'paid','new',987,'paid');
  INSERT INTO test_results VALUES (24001,24001,1,false),(24002,24001,3,true),(24003,24002,1,true);
  INSERT INTO customer_staging VALUES (24001,' Extra@example.test ','Guest',40,250,'paid','new',1,'paid');`,
  },
];
