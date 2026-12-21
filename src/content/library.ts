import type { DatasetId } from "../datasets/manifests";
import { appliedFixture, appliedInterviews, appliedLessons } from "./applied";
import { appliedQa } from "./audits";
import { interviews, variations } from "./interviews";
export { interviews };

export type Challenge = {
  id: string;
  title: string;
  datasetId: DatasetId;
  datasetVersion: number;
  difficulty: "beginner" | "intermediate" | "medium" | "advanced";
  kind: "read" | "write";
  prompt: string;
  reference: string;
  hint: string;
  explanation: string;
  ordered?: boolean;
  scenario?: string;
  topic?: string;
  context?: string;
};

export type Lesson = {
  dataset?: DatasetId;
  title: string;
  topic: string;
  objective: string;
  example: string;
  explanation: string;
  practice: string;
  answer: string;
};

export const coreLessons: Lesson[] = [
  {
    title: "First SELECT",
    topic: "Fundamentals",
    objective: "Read rows and project named columns.",
    example: "SELECT emp_id, name FROM employees ORDER BY emp_id;",
    explanation:
      "A projection controls what each result row contains. ORDER BY requests a repeatable presentation.",
    practice: "List department IDs and names in ID order.",
    answer: "SELECT dept_id, name FROM departments ORDER BY dept_id;",
  },
  {
    title: "Filter with WHERE",
    topic: "Filters",
    objective: "Keep rows that satisfy a condition.",
    example: "SELECT name, salary FROM employees WHERE salary >= 45000;",
    explanation:
      "WHERE keeps rows when its predicate is true. Unknown comparisons to NULL do not pass.",
    practice: "Find employees hired on or after July 1, 2024.",
    answer:
      "SELECT name, hired_on FROM employees WHERE hired_on >= DATE '2024-07-01';",
  },
  {
    title: "Work with NULL",
    topic: "Filters",
    objective: "Find missing values without treating them as zero.",
    example: "SELECT name FROM employees WHERE salary IS NULL;",
    explanation:
      "NULL records an unknown value. IS NULL is a predicate designed for missing data.",
    practice: "Find employees with no department assigned.",
    answer: "SELECT name FROM employees WHERE dept_id IS NULL;",
  },
  {
    title: "Sort and limit",
    topic: "Filters",
    objective: "Choose a predictable top-N result.",
    example:
      "SELECT name, salary FROM employees WHERE salary IS NOT NULL ORDER BY salary DESC, emp_id LIMIT 3;",
    explanation:
      "A tie-breaker makes LIMIT deterministic when primary sort values repeat.",
    practice: "Show the five most recent hires with an ID tie-breaker.",
    answer:
      "SELECT name, hired_on FROM employees ORDER BY hired_on DESC, emp_id LIMIT 5;",
  },
  {
    title: "Group salaries",
    topic: "Aggregation",
    objective:
      "Get a summary for every department represented in the employee table.",
    example: "SELECT dept_id, COUNT(*) FROM employees GROUP BY dept_id;",
    explanation:
      "GROUP BY creates one result per group. COUNT(*) includes rows with NULL fields.",
    practice: "Find the highest known salary in each department.",
    answer: "SELECT dept_id, MAX(salary) FROM employees GROUP BY dept_id;",
  },
  {
    title: "Filter groups",
    topic: "Aggregation",
    objective: "Filter an aggregate using HAVING.",
    example:
      "SELECT dept_id, COUNT(*) FROM employees GROUP BY dept_id HAVING COUNT(*) >= 3;",
    explanation:
      "WHERE filters input rows. HAVING applies conditions after grouping.",
    practice: "Find groups with at least two non-null salaries.",
    answer:
      "SELECT dept_id, COUNT(salary) FROM employees GROUP BY dept_id HAVING COUNT(salary) >= 2;",
  },
  {
    title: "Join employees and departments",
    topic: "Joins",
    objective: "Connect rows through an existing foreign key.",
    example:
      "SELECT e.name, d.name AS department FROM employees e JOIN departments d ON d.dept_id = e.dept_id;",
    explanation: "An inner join returns rows with a match on both sides.",
    practice:
      "Join projects with their locations and return each project name and city.",
    answer:
      "SELECT p.name, l.city FROM projects p JOIN locations l ON l.location_id=p.location_id;",
  },
  {
    title: "Retain unmatched rows",
    topic: "Joins",
    objective: "Keep departments that have no staff.",
    example:
      "SELECT d.name, e.name FROM departments d LEFT JOIN employees e ON e.dept_id = d.dept_id;",
    explanation:
      "A left join keeps every left row and supplies NULLs for missing right rows.",
    practice: "Count employees for every department, including zero.",
    answer:
      "SELECT d.name, COUNT(e.emp_id) FROM departments d LEFT JOIN employees e ON e.dept_id = d.dept_id GROUP BY d.name;",
  },
  {
    title: "Self join",
    topic: "Joins",
    objective: "Use a second alias to navigate a hierarchy.",
    example:
      "SELECT e.name, m.name AS manager FROM employees e LEFT JOIN employees m ON m.emp_id=e.manager_id;",
    explanation: "Each alias represents a different role for the same table.",
    practice: "List employees who report directly to employee 101.",
    answer:
      "SELECT e.name FROM employees e JOIN employees m ON m.emp_id=e.manager_id WHERE m.emp_id=101;",
  },
  {
    title: "Scalar subquery",
    topic: "Subqueries",
    objective: "Compare each row with one aggregate value.",
    example:
      "SELECT name FROM employees WHERE salary > (SELECT AVG(salary) FROM employees);",
    explanation: "A scalar subquery supplies one comparison value.",
    practice: "Find all employees whose salary equals the company maximum.",
    answer:
      "SELECT name FROM employees WHERE salary = (SELECT MAX(salary) FROM employees);",
  },
  {
    title: "Correlated EXISTS",
    topic: "Subqueries",
    objective: "Test whether a row has a related record.",
    example:
      "SELECT d.name FROM departments d WHERE EXISTS (SELECT 1 FROM employees e WHERE e.dept_id=d.dept_id);",
    explanation:
      "EXISTS checks for a related row regardless of its selected values.",
    practice: "Find departments with no employees.",
    answer:
      "SELECT d.name FROM departments d WHERE NOT EXISTS (SELECT 1 FROM employees e WHERE e.dept_id=d.dept_id);",
  },
  {
    title: "Combine sets",
    topic: "Subqueries",
    objective: "Compare the deduplication behavior of UNION and UNION ALL.",
    example:
      "SELECT dept_id FROM employees UNION SELECT dept_id FROM projects;",
    explanation:
      "UNION removes duplicates from the combined rows. UNION ALL preserves multiplicity.",
    practice: "List represented employee departments that have no project.",
    answer:
      "SELECT dept_id FROM employees WHERE dept_id IS NOT NULL EXCEPT SELECT dept_id FROM projects;",
  },
  {
    title: "Define a table",
    topic: "DDL and DML",
    objective: "Define columns, required data, and row identity.",
    example:
      "CREATE TEMP TABLE study_notes (id integer PRIMARY KEY, body text NOT NULL);",
    explanation:
      "A temporary table lives in your current session. Column constraints protect the stored data.",
    practice:
      "Create a temporary scores table with a primary key and a mark constrained to 0–100.",
    answer:
      "CREATE TEMP TABLE study_scores (id integer PRIMARY KEY, mark integer NOT NULL CHECK (mark BETWEEN 0 AND 100));",
  },
  {
    title: "Insert and RETURNING",
    topic: "DDL and DML",
    objective: "Read values PostgreSQL actually inserted.",
    example:
      "CREATE TEMP TABLE insert_practice (id integer GENERATED ALWAYS AS IDENTITY, body text); INSERT INTO insert_practice (body) VALUES ('draft') RETURNING id, body;",
    explanation:
      "RETURNING can show identity and default values in the same operation.",
    practice:
      "Insert two rows into a temporary table and return their generated IDs.",
    answer:
      "CREATE TEMP TABLE generated_notes (id integer GENERATED ALWAYS AS IDENTITY, body text); INSERT INTO generated_notes (body) VALUES ('first'), ('second') RETURNING id;",
  },
  {
    title: "Check constraints",
    topic: "Constraints",
    objective: "Apply a rule to each stored value.",
    example:
      "CREATE TEMP TABLE constraint_demo (quantity integer CHECK (quantity > 0));",
    explanation:
      "A CHECK rejects rows for which its predicate is false. Combine it with NOT NULL when a value is required.",
    practice: "Define a required positive numeric amount.",
    answer:
      "CREATE TEMP TABLE required_amount (amount numeric NOT NULL CHECK (amount > 0));",
  },
  {
    title: "Roll back an edit",
    topic: "Transactions",
    objective: "Inspect a change before reverting it.",
    example:
      "BEGIN; UPDATE employees SET salary=salary+1000 WHERE emp_id=101; SELECT salary FROM employees WHERE emp_id=101; ROLLBACK;",
    explanation:
      "ROLLBACK discards uncommitted changes. All workbench tabs share the active transaction.",
    practice:
      "Delete an employee assignment in a transaction, then roll it back.",
    answer:
      "BEGIN; DELETE FROM assignments WHERE emp_id=101; ROLLBACK; SELECT COUNT(*) FROM assignments WHERE emp_id=101;",
  },
  {
    title: "Name a query with WITH",
    topic: "CTEs",
    objective: "Factor a useful intermediate result out of a query.",
    example:
      "WITH headcount AS (SELECT dept_id, COUNT(*) AS staff FROM employees GROUP BY dept_id) SELECT * FROM headcount ORDER BY staff DESC;",
    explanation:
      "A common table expression is referenced like a named relation inside its statement.",
    practice:
      "Calculate project hours in a CTE and return groups with more than 40 total hours.",
    answer:
      "WITH hours_by_project AS (SELECT project_id, SUM(hours) AS total FROM assignments GROUP BY project_id) SELECT * FROM hours_by_project WHERE total > 40;",
  },
  {
    title: "Rank salary ties",
    topic: "Window functions",
    objective: "Rank rows without collapsing them.",
    example:
      "SELECT name, salary, DENSE_RANK() OVER (ORDER BY salary DESC) FROM employees WHERE salary IS NOT NULL;",
    explanation:
      "DENSE_RANK gives peers the same rank and leaves no gap after a tie.",
    practice:
      "Rank employees by salary inside each department, excluding NULL salaries.",
    answer:
      "SELECT name, dept_id, DENSE_RANK() OVER (PARTITION BY dept_id ORDER BY salary DESC) FROM employees WHERE salary IS NOT NULL;",
  },
  {
    title: "Read an execution plan",
    topic: "Indexing",
    objective: "Inspect the planner's proposed execution strategy.",
    example: "EXPLAIN SELECT * FROM employees WHERE emp_id=101;",
    explanation:
      "EXPLAIN shows the proposed plan. EXPLAIN ANALYZE runs the statement and measures it.",
    practice: "Explain a query filtering attendance by its composite key.",
    answer:
      "EXPLAIN SELECT * FROM attendance WHERE emp_id=101 AND work_date=DATE '2025-01-01';",
  },
  {
    title: "Detect duplicates",
    topic: "QA scenarios",
    objective: "Use grouped counts to identify repeated values.",
    example:
      "SELECT salary, COUNT(*) FROM employees WHERE salary IS NOT NULL GROUP BY salary HAVING COUNT(*) > 1;",
    explanation:
      "A count larger than one highlights repetitions. Decide whether a repetition violates an actual requirement.",
    practice: "Find dates on which more than one employee was hired.",
    answer:
      "SELECT hired_on, COUNT(*) FROM employees GROUP BY hired_on HAVING COUNT(*) > 1;",
  },
];

export const coreInterviews: Challenge[] = [
  {
    id: "second-salary",
    title: "Second-highest salary",
    datasetId: "company",
    datasetVersion: 1,
    difficulty: "intermediate",
    kind: "read",
    prompt:
      "Return one row containing the second-highest distinct non-null salary, or NULL when it does not exist.",
    reference:
      "SELECT MAX(salary) FROM employees WHERE salary < (SELECT MAX(salary) FROM employees)",
    hint: "Find the highest salary after excluding all copies of the maximum.",
    explanation: "DENSE_RANK can also assign one rank per distinct salary.",
  },
  {
    id: "no-staff",
    title: "Unstaffed departments",
    datasetId: "company",
    datasetVersion: 1,
    difficulty: "beginner",
    kind: "read",
    prompt: "Return the names of departments that contain no employees.",
    reference:
      "SELECT d.name FROM departments d WHERE NOT EXISTS (SELECT FROM employees e WHERE e.dept_id=d.dept_id)",
    hint: "Check for the absence of a matching employee.",
    explanation:
      "A left join with a NULL test on the non-null employee ID is equivalent.",
  },
  {
    id: "above-average",
    title: "Above-average salaries",
    datasetId: "company",
    datasetVersion: 1,
    difficulty: "beginner",
    kind: "read",
    prompt:
      "Return employee IDs whose salary exceeds the company-wide average of known salaries.",
    reference:
      "SELECT emp_id FROM employees WHERE salary > (SELECT AVG(salary) FROM employees)",
    hint: "Compute the average in a scalar subquery.",
    explanation:
      "AVG ignores missing salaries. Employees with missing salaries also fail the comparison.",
  },
  {
    id: "top-per-team",
    title: "Top earners per team",
    datasetId: "company",
    datasetVersion: 1,
    difficulty: "advanced",
    kind: "read",
    prompt:
      "Return IDs of all employees who share their department's highest known salary. Exclude unassigned employees.",
    reference:
      "SELECT emp_id FROM (SELECT emp_id, DENSE_RANK() OVER (PARTITION BY dept_id ORDER BY salary DESC) AS rank FROM employees WHERE salary IS NOT NULL AND dept_id IS NOT NULL) ranked WHERE rank=1",
    hint: "Partition a rank by department and keep all peers at rank one.",
    explanation:
      "Joining employees to a grouped MAX gives the same result and also keeps ties.",
  },
  {
    id: "manager-count",
    title: "Manager headcount",
    datasetId: "company",
    datasetVersion: 1,
    difficulty: "intermediate",
    kind: "read",
    prompt:
      "Return manager ID and direct report count for managers with at least two direct reports.",
    reference:
      "SELECT manager_id, COUNT(*) FROM employees WHERE manager_id IS NOT NULL GROUP BY manager_id HAVING COUNT(*) >= 2",
    hint: "HAVING can filter a grouped count.",
    explanation: "Grouping on manager_id avoids grouping by nonunique names.",
  },
  {
    id: "first-hires",
    title: "Oldest hires",
    datasetId: "company",
    datasetVersion: 1,
    difficulty: "beginner",
    kind: "read",
    prompt:
      "Return employee IDs of the three earliest hires, sorted oldest first, then by ID ascending.",
    reference: "SELECT emp_id FROM employees ORDER BY hired_on, emp_id LIMIT 3",
    hint: "Sort the dates and break ties before applying LIMIT.",
    explanation: "A deterministic top-three needs both order keys.",
    ordered: true,
  },
  {
    id: "missing-pay",
    title: "Missing compensation",
    datasetId: "company",
    datasetVersion: 1,
    difficulty: "beginner",
    kind: "read",
    prompt: "Return IDs for all employees with an unknown salary.",
    reference: "SELECT emp_id FROM employees WHERE salary IS NULL",
    hint: "Use a dedicated NULL predicate.",
    explanation: "A SQL NULL comparison using equals produces unknown.",
  },
  {
    id: "team-pay",
    title: "Payroll by department",
    datasetId: "company",
    datasetVersion: 1,
    difficulty: "intermediate",
    kind: "read",
    prompt:
      "Return department ID and the sum of known salaries for every department. Use zero for any department with no known salaries.",
    reference:
      "SELECT d.dept_id, COALESCE(SUM(e.salary), 0) FROM departments d LEFT JOIN employees e USING(dept_id) GROUP BY d.dept_id",
    hint: "Preserve every department using a left join.",
    explanation:
      "SUM is NULL when the group contains no known input. COALESCE supplies the requested zero.",
  },
  {
    id: "unassigned-work",
    title: "Employees without assignments",
    datasetId: "company",
    datasetVersion: 1,
    difficulty: "intermediate",
    kind: "read",
    prompt: "Return the IDs of employees with no project assignments.",
    reference:
      "SELECT emp_id FROM employees EXCEPT SELECT emp_id FROM assignments",
    hint: "Set subtraction or NOT EXISTS can express this anti-join.",
    explanation:
      "An EXCEPT compares result rows and handles repeated input rows.",
  },
  {
    id: "raise",
    title: "Update one salary",
    datasetId: "company",
    datasetVersion: 1,
    difficulty: "intermediate",
    kind: "write",
    prompt:
      "Add exactly 1,000 to employee 104's salary. Keep all other data and schema unchanged. Submit one UPDATE statement.",
    reference: "UPDATE employees SET salary=salary+1000 WHERE emp_id=104",
    hint: "Constrain the update by the primary key and derive the value from the current salary.",
    explanation: "A relative update works when the starting salary changes.",
    ordered: false,
  },
  {
    id: "pay-index",
    title: "Index the salary column",
    datasetId: "company",
    datasetVersion: 1,
    difficulty: "advanced",
    kind: "write",
    prompt:
      "Create a B-tree index named employees_salary_idx on employees(salary). Keep all existing data and schema otherwise unchanged.",
    reference: "CREATE INDEX employees_salary_idx ON employees (salary)",
    hint: "PostgreSQL uses B-tree indexes by default.",
    explanation:
      "The evaluator checks both the index definition and the original rows.",
    ordered: false,
  },
];

export const coreQa: Challenge[] = [
  {
    id: "duplicate-emails",
    title: "Duplicate staging emails",
    datasetId: "software-qa",
    datasetVersion: 1,
    difficulty: "intermediate",
    kind: "read",
    prompt:
      "Return lowercase, trimmed, non-null email values that occur more than once.",
    reference:
      "SELECT lower(trim(email)) FROM customer_staging WHERE email IS NOT NULL GROUP BY lower(trim(email)) HAVING COUNT(*) > 1",
    hint: "Normalize casing and whitespace before grouping.",
    explanation:
      "The staging feed permits duplicate values so validation can detect them.",
    scenario:
      "Normalize and deduplicate the feed before enforcing a unique index.",
  },
  {
    id: "required-fields",
    title: "Missing required values",
    datasetId: "software-qa",
    datasetVersion: 1,
    difficulty: "intermediate",
    kind: "read",
    prompt:
      "Return IDs where the email is NULL or blank, or the display name is NULL or blank.",
    reference:
      "SELECT id FROM customer_staging WHERE nullif(trim(email),'') IS NULL OR nullif(trim(display_name),'') IS NULL",
    hint: "NULLIF can map an empty string to NULL after trimming.",
    explanation:
      "Whitespace-only text and NULL both violate the required-field rule.",
    scenario:
      "Submit a repaired feed, then rerun the requirement query and confirm it returns zero rows.",
  },
  {
    id: "orphan-owner",
    title: "Orphan tester references",
    datasetId: "software-qa",
    datasetVersion: 1,
    difficulty: "intermediate",
    kind: "read",
    prompt:
      "Return staging IDs with a non-null tester ID that does not exist in testers.",
    reference:
      "SELECT s.id FROM customer_staging s WHERE tester_id IS NOT NULL AND NOT EXISTS (SELECT FROM testers t WHERE t.id=s.tester_id)",
    hint: "A missing match is distinct from an optional NULL tester ID.",
    explanation: "The staging table deliberately omits a foreign key.",
    scenario:
      "Reconcile the IDs before adding a foreign key to the final table.",
  },
  {
    id: "payment-mismatch",
    title: "Incorrect paid amounts",
    datasetId: "software-qa",
    datasetVersion: 1,
    difficulty: "intermediate",
    kind: "read",
    prompt:
      "Return IDs whose status is paid and whose paid amount differs from the expected amount. A missing paid amount is a mismatch when the expected amount is known.",
    reference:
      "SELECT id FROM customer_staging WHERE status='paid' AND paid_amount IS DISTINCT FROM expected_amount",
    hint: "Use an operator that compares NULLs explicitly.",
    explanation: "Ordinary inequality misses rows where one side is unknown.",
    scenario:
      "Compare the corrected feed against its expected amounts before accepting it.",
  },
  {
    id: "invalid-transition",
    title: "Invalid paid transitions",
    datasetId: "software-qa",
    datasetVersion: 1,
    difficulty: "intermediate",
    kind: "read",
    prompt: "Return IDs that moved from paid to a different status.",
    reference:
      "SELECT id FROM customer_staging WHERE prior_status='paid' AND status IS DISTINCT FROM 'paid'",
    hint: "Compare the prior and current status fields.",
    explanation:
      "The rule is one-directional. Moving from new to paid is allowed.",
    scenario:
      "Reject backward transitions in the application and rerun the check.",
  },
  {
    id: "unexpected-status",
    title: "Out-of-domain staging status",
    datasetId: "software-qa",
    datasetVersion: 1,
    difficulty: "intermediate",
    kind: "read",
    prompt: "Return IDs whose status is NULL or outside new and paid.",
    reference:
      "SELECT id FROM customer_staging WHERE status NOT IN ('new','paid') OR status IS NULL",
    hint: "A NOT IN check alone leaves SQL NULL unclassified.",
    explanation: "Staging accepts bad values for validation.",
    scenario: "Add a CHECK constraint and NOT NULL to the clean destination.",
  },
  {
    id: "api-drift",
    title: "API payload drift",
    datasetId: "software-qa",
    datasetVersion: 1,
    difficulty: "intermediate",
    kind: "read",
    prompt:
      "Return IDs where the imported API status and database status differ, including one-sided NULLs.",
    reference:
      "SELECT id FROM customer_staging WHERE api_status IS DISTINCT FROM status",
    hint: "IS DISTINCT FROM detects mismatches when one side is NULL.",
    explanation:
      "The synthetic API payload lives alongside its database record.",
    scenario:
      "Resynchronize the payload and verify the result returns zero IDs.",
  },
  {
    id: "missing-defect",
    title: "Failed tests without a defect",
    datasetId: "software-qa",
    datasetVersion: 1,
    difficulty: "intermediate",
    kind: "read",
    prompt: "Return IDs for failed test results that have no defect record.",
    reference:
      "SELECT r.id FROM test_results r WHERE NOT r.passed AND NOT EXISTS (SELECT FROM defects d WHERE d.result_id=r.id)",
    hint: "Search for a missing relationship for the failed subset.",
    explanation:
      "This audit catches regression failures that have not been triaged.",
    scenario:
      "Create or link defects for all open failures then rerun the audit.",
  },
];

export const lessons = [...coreLessons, ...appliedLessons];
export const classicInterviews: Challenge[] = [
  ...coreInterviews,
  ...appliedInterviews,
  {
    id: "reconcile-invoices",
    title: "Reconcile subscription invoices",
    datasetId: "subscriptions",
    datasetVersion: 1,
    difficulty: "advanced",
    kind: "read",
    ordered: true,
    prompt:
      "Return each invoice ID and nonzero outstanding balance, ordered by invoice ID. Subtract all captured amounts, ignoring failed attempts. Include invoices with no payments and negative balances for overpayments.",
    reference: `SELECT i.id, i.amount - COALESCE(p.received, 0) AS balance
FROM invoices i
LEFT JOIN (
    SELECT invoice_id, SUM(amount) AS received
    FROM payments WHERE status = 'captured'
    GROUP BY invoice_id
) p ON p.invoice_id = i.id
WHERE i.amount <> COALESCE(p.received, 0)
ORDER BY i.id`,
    hint: "Sum the captured amounts per invoice before joining them to the bill.",
    explanation:
      "A left join preserves unpaid invoices. Aggregating payments first prevents split payments from multiplying the invoice amount.",
  },
];
export const qaScenarios = [...coreQa, ...appliedQa];
export const challenges = [...interviews, ...classicInterviews, ...qaScenarios];

export function challengeFixtures(challenge: Challenge) {
  if (challenge.id.startsWith("medium-")) return variations(challenge);
  if (challenge.id === "reconcile-invoices")
    return [
      "",
      "UPDATE payments SET amount=amount-1 WHERE id=11; UPDATE payments SET amount=amount+2 WHERE id=21;",
      "DELETE FROM payments WHERE invoice_id IN (3,5,13); UPDATE payments SET status='failed' WHERE invoice_id=7;",
    ];
  if (challenge.id.startsWith("applied-"))
    return ["", appliedFixture(challenge.datasetId)];
  if (challenge.datasetId === "company")
    return [
      "",
      `UPDATE employees SET salary = salary * 1.1 + 31 WHERE salary IS NOT NULL;
      UPDATE employees SET manager_id=106 WHERE emp_id IN (110,112);
      UPDATE employees SET hired_on=DATE '2019-01-01' WHERE emp_id=108;
      UPDATE employees SET salary=NULL, dept_id=4 WHERE emp_id=109;
      DELETE FROM assignments WHERE emp_id IN (103,107);
      UPDATE departments SET name='Customer Success' WHERE dept_id=4;`,
      `UPDATE employees SET salary=50000 WHERE emp_id % 2=0;
      UPDATE employees SET salary=NULL WHERE emp_id % 2=1;
      UPDATE employees SET dept_id=NULL WHERE emp_id=106;`,
    ];
  return [
    "",
    `UPDATE customer_staging SET email='another@example.test', display_name='Replacement' WHERE id=3;
      INSERT INTO customer_staging VALUES (6,' ANOTHER@example.test ',NULL,41,NULL,'paid','paid',200,'new'), (7,'unique@example.test','Entry',1,1,'new','paid',NULL,NULL);
      INSERT INTO defects VALUES (30,104,'high'), (31,1,'low');
      INSERT INTO test_runs VALUES (51,1,1), (52,1,1);
      INSERT INTO test_cases VALUES (21,1,'Unexecuted case');
      INSERT INTO builds VALUES (11,2,DATE '2025-02-11');
      UPDATE customer_staging SET paid_amount=-4 WHERE id=7;
      UPDATE customer_staging SET email='invalid feed address' WHERE id=5;`,
  ];
}
