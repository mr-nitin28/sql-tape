import type { DatasetId } from "../datasets/manifests";
import type { Challenge, Lesson } from "./library";

type Domain = {
  dataset: Exclude<DatasetId, "empty">;
  title: string;
  child: string;
  childKey: string;
  parent: string;
  parentKey: string;
  relation: string;
  metric: string;
  metricLabel: string;
  threshold: number;
  variation: string;
};

const domains: Domain[] = [
  {
    dataset: "subscriptions",
    title: "Subscriptions",
    child: "payments",
    childKey: "id",
    parent: "invoices",
    parentKey: "id",
    relation: "invoice_id",
    metric: "c.amount",
    metricLabel: "attempted amount (including failed attempts)",
    threshold: 30,
    variation:
      "UPDATE payments SET amount=amount+3.25 WHERE id%3=0; DELETE FROM payments WHERE invoice_id%5=0;",
  },
  {
    dataset: "company",
    title: "Company",
    child: "employees",
    childKey: "emp_id",
    parent: "departments",
    parentKey: "dept_id",
    relation: "dept_id",
    metric: "c.salary",
    metricLabel: "salary",
    threshold: 45000,
    variation:
      "UPDATE employees SET salary=salary*1.5+17 WHERE emp_id % 3=0; UPDATE employees SET dept_id=4 WHERE emp_id=105;",
  },
  {
    dataset: "ecommerce",
    title: "E-commerce",
    child: "products",
    childKey: "id",
    parent: "categories",
    parentKey: "id",
    relation: "category_id",
    metric: "c.price",
    metricLabel: "price",
    threshold: 80,
    variation:
      "UPDATE products SET price=price+19 WHERE id % 3=0; UPDATE products SET category_id=NULL WHERE id % 11=0;",
  },
  {
    dataset: "banking",
    title: "Banking",
    child: "transactions",
    childKey: "id",
    parent: "accounts",
    parentKey: "id",
    relation: "account_id",
    metric: "c.amount",
    metricLabel: "posted amount",
    threshold: 40,
    variation:
      "UPDATE transactions SET amount=amount-15 WHERE id % 3=0; UPDATE transactions SET account_id=NULL WHERE id % 11=0;",
  },
  {
    dataset: "education",
    title: "Education",
    child: "results",
    childKey: "id",
    parent: "exams",
    parentKey: "id",
    relation: "exam_id",
    metric: "c.marks",
    metricLabel: "marks",
    threshold: 65,
    variation:
      "UPDATE results SET marks=(marks+21)%101 WHERE id % 3=0; UPDATE results SET exam_id=NULL WHERE id % 11=0;",
  },
  {
    dataset: "healthcare",
    title: "Healthcare",
    child: "invoices",
    childKey: "id",
    parent: "appointments",
    parentKey: "id",
    relation: "appointment_id",
    metric: "c.amount",
    metricLabel: "invoice amount",
    threshold: 400,
    variation:
      "UPDATE invoices SET amount=amount+850 WHERE id % 3=0; UPDATE invoices SET appointment_id=NULL WHERE id % 11=0;",
  },
  {
    dataset: "software-qa",
    title: "Software QA",
    child: "test_results",
    childKey: "id",
    parent: "test_runs",
    parentKey: "id",
    relation: "run_id",
    metric: "(CASE WHEN c.passed THEN 1 ELSE 0 END)",
    metricLabel: "pass indicator (1 for pass, 0 for fail)",
    threshold: 1,
    variation:
      "UPDATE test_results SET passed=NOT passed, run_id=1+(id+5)%50 WHERE id % 3=0;",
  },
];

type Drill = {
  code: string;
  title: string;
  topic: string;
  prompt: string;
  query: string;
  hint: string;
  explanation: string;
  ordered?: boolean;
};

function drills(domain: Domain, alternate = false): Drill[] {
  const { child, parent, childKey, parentKey, relation, metric, metricLabel } =
    domain;
  const cap = alternate ? 7 : 5;
  const cutoff = alternate
    ? Math.floor(domain.threshold / 2)
    : domain.threshold;
  const cid = `c.${childKey}`;
  const pid = `p.${parentKey}`;
  const group = `c.${relation}`;
  const base = `FROM ${child} AS c`;
  const left = `FROM ${parent} AS p LEFT JOIN ${child} AS c ON ${group}=${pid}`;
  const where = `WHERE ${metric} IS NOT NULL`;
  const groupBy = `GROUP BY ${pid}`;
  const order = alternate ? "ASC" : "DESC";
  const direction = alternate ? "ascending" : "descending";
  const compare = alternate ? "<=" : ">=";
  const boundary = alternate ? "at or below" : "at or above";
  return [
    {
      code: "threshold",
      title: "Threshold filter",
      topic: "Filters",
      prompt: `Return ${child} IDs with ${metricLabel} ${boundary} ${cutoff}.`,
      query: `SELECT ${cid} ${base} WHERE ${metric} ${compare} ${cutoff}`,
      hint: "Use an inclusive comparison in WHERE.",
      explanation:
        "The WHERE predicate keeps true comparisons. Missing metric values are excluded.",
    },
    {
      code: "top",
      title: alternate ? "Lowest known values" : "Highest known values",
      topic: "Filters",
      prompt: `Return up to ${cap} IDs from ${child}, sorted by known ${metricLabel} in ${direction} order, then ID ascending. Exclude NULL metrics.`,
      query: `SELECT ${cid} ${base} ${where} ORDER BY ${metric} ${order}, ${cid} LIMIT ${cap}`,
      hint: "Sort before limiting and include a tie-breaker.",
      explanation:
        "Sorting by the ID supplies stable selection when rows share a metric.",
      ordered: true,
    },
    {
      code: "coverage",
      title: "Parent coverage",
      topic: "Joins",
      prompt: `Return each ${parent} ID followed by the number of ${child} rows associated with it. Include parents with zero matches.`,
      query: alternate
        ? `SELECT ${pid}, (SELECT COUNT(*) ${base} WHERE ${group}=${pid}) FROM ${parent} AS p`
        : `SELECT ${pid}, COUNT(${cid}) ${left} ${groupBy}`,
      hint: "Count matching child IDs or use a correlated count.",
      explanation:
        "COUNT of a non-null child ID excludes the placeholder row from a left join.",
    },
    {
      code: "anti",
      title: "Missing relationships",
      topic: "Subqueries",
      prompt: `Return IDs from ${parent} with no matching rows in ${child}.`,
      query: alternate
        ? `SELECT ${pid} ${left} WHERE ${cid} IS NULL`
        : `SELECT ${pid} FROM ${parent} AS p WHERE NOT EXISTS (SELECT 1 ${base} WHERE ${group}=${pid})`,
      hint: "Use an anti-join with NOT EXISTS or LEFT JOIN.",
      explanation: "A parent with zero matches passes the anti-join.",
    },
    {
      code: "group-total",
      title: "Totals by parent",
      topic: "Aggregation",
      prompt: `Return ${parent} ID and total ${metricLabel} per parent, with an exact zero when no non-null value exists.`,
      query: alternate
        ? `SELECT ${pid}, COALESCE((SELECT SUM(${metric}) ${base} WHERE ${group}=${pid}),0) FROM ${parent} p`
        : `SELECT ${pid}, COALESCE(SUM(${metric}),0) ${left} ${groupBy}`,
      hint: "SUM and COALESCE handle the total and the empty-group value.",
      explanation:
        "The parent side of the left join ensures every parent has a result, including groups with no known values.",
    },
    {
      code: "duplicates",
      title: alternate ? "Unshared measurements" : "Repeated measurements",
      topic: "Aggregation",
      prompt: `Return known ${metricLabel} values and their counts where the count is ${alternate ? "exactly one" : "at least two"} in ${child}.`,
      query: `SELECT ${metric}, COUNT(*) ${base} ${where} GROUP BY ${metric} HAVING COUNT(*) ${alternate ? "= 1" : ">= 2"}`,
      hint: "Filter the grouped count with HAVING.",
      explanation:
        "GROUP BY creates a row per metric value. HAVING retains groups with the requested count.",
    },
    {
      code: "any",
      title: "Threshold presence",
      topic: "Subqueries",
      prompt: `Return distinct ${parent} IDs with any linked ${child} row whose ${metricLabel} is ${boundary} ${cutoff}.`,
      query: `SELECT ${pid} FROM ${parent} p WHERE EXISTS (SELECT 1 ${base} WHERE ${group}=${pid} AND ${metric} ${compare} ${cutoff})`,
      hint: "Correlate a subquery on the parent ID.",
      explanation:
        "An EXISTS predicate emits a parent once even if it has several matching children.",
    },
    {
      code: "ranks",
      title: "Dense ranks by parent",
      topic: "Window functions",
      prompt: `Return ${child} ID and dense rank of known ${metricLabel} within its parent, ranked ${direction}. Exclude unlinked rows and NULL metrics.`,
      query: `SELECT ${cid}, DENSE_RANK() OVER (PARTITION BY ${group} ORDER BY ${metric} ${order}) ${base} ${where} AND ${group} IS NOT NULL`,
      hint: "Use DENSE_RANK, partitioned by the foreign key.",
      explanation:
        "Peers share a rank. The next distinct metric gets the next rank without a gap.",
    },
    {
      code: "global",
      title: alternate ? "Below the mean" : "Above the mean",
      topic: "Subqueries",
      prompt: `Return IDs from ${child} with ${metricLabel} strictly ${alternate ? "below" : "above"} the global mean of known values.`,
      query: `SELECT ${cid} ${base} WHERE ${metric} ${alternate ? "<" : ">"} (SELECT AVG(${metric}) ${base})`,
      hint: "Calculate the global mean in a scalar subquery.",
      explanation:
        "The uncorrelated aggregate is computed over all rows. AVG excludes SQL NULL.",
    },
    {
      code: "maximum",
      title: alternate ? "Lowest tied rows" : "Highest tied rows",
      topic: "Joins",
      prompt: `Return IDs for every linked ${child} row that shares the ${alternate ? "lowest" : "highest"} known ${metricLabel} in its parent.`,
      query: `WITH extreme AS (SELECT ${group}, ${alternate ? "MIN" : "MAX"}(${metric}) AS value ${base} GROUP BY ${group}) SELECT ${cid} ${base} JOIN extreme e ON e.${relation}=${group} AND e.value=${metric}`,
      hint: "Join child rows to one extreme per parent.",
      explanation:
        "Comparing the metric against its grouped extreme retains all ties.",
    },
    {
      code: "ordinal",
      title: "Partition row numbers",
      topic: "Window functions",
      prompt: `Return linked ${child} IDs and their one-based position within each parent when sorted by child ID ${direction}.`,
      query: `SELECT ${cid}, ROW_NUMBER() OVER (PARTITION BY ${group} ORDER BY ${cid} ${order}) ${base} WHERE ${group} IS NOT NULL`,
      hint: "Use ROW_NUMBER with a parent partition.",
      explanation:
        "Each partition counts independently from one. The unique ID supplies a total order.",
    },
    {
      code: "combined",
      title: "Cap and running totals",
      topic: "CTEs",
      prompt: `Select up to ${cap} rows from ${child} with known ${metricLabel}, using ID ${direction} to choose them. Return ID, metric, and the running total in that order.`,
      query: `WITH picked AS (SELECT ${cid} AS item, ${metric} AS metric ${base} ${where} ORDER BY ${cid} ${order} LIMIT ${cap}) SELECT item, metric, SUM(metric) OVER (ORDER BY item ${order} ROWS UNBOUNDED PRECEDING) FROM picked ORDER BY item ${order}`,
      hint: "Limit the input in a CTE, then apply a window sum.",
      explanation:
        "The explicit ROWS frame adds each picked measurement to the preceding running total.",
      ordered: true,
    },
    {
      code: "gap",
      title: "Difference from neighboring row",
      topic: "Window functions",
      prompt: `Return ${child} ID and its ${metricLabel} minus the ${alternate ? "next" : "previous"} known metric in the same parent when ordered by ID ascending. Include NULL differences for rows without a neighbor and exclude missing parent IDs or metrics.`,
      query: `SELECT ${cid}, ${metric}-${alternate ? "LEAD" : "LAG"}(${metric}) OVER (PARTITION BY ${group} ORDER BY ${cid}) ${base} ${where} AND ${group} IS NOT NULL`,
      hint: "Use a neighbor window function with a parent partition.",
      explanation:
        "The neighbor is calculated after filtering the input, so it always refers to a row with a known metric.",
    },
    {
      code: "set",
      title: alternate ? "Exclusive parent IDs" : "Common parent IDs",
      topic: "Subqueries",
      prompt: `Return ${parent} IDs ${alternate ? "without" : "with"} a linked ${child} row whose ${metricLabel} is at or above ${domain.threshold}.`,
      query: `SELECT ${parentKey} FROM ${parent} ${alternate ? "EXCEPT" : "INTERSECT"} SELECT ${group} ${base} WHERE ${metric} >= ${domain.threshold}`,
      hint: "Compare two sets of IDs using a PostgreSQL set operator.",
      explanation:
        "The set operator collapses duplicates and keeps parent membership as requested.",
    },
    {
      code: "rollup",
      title: "Conditional summary",
      topic: "Aggregation",
      prompt: `Return each ${parent} ID, requested threshold count, and total linked row count. A threshold match has ${metricLabel} ${boundary} ${cutoff}. Include parents with no linked rows.`,
      query: `SELECT ${pid}, COUNT(${cid}) FILTER (WHERE ${metric} ${compare} ${cutoff}), COUNT(${cid}) ${left} ${groupBy}`,
      hint: "Use conditional aggregation with FILTER.",
      explanation:
        "The filtered aggregate excludes rows that fail its predicate. The second aggregate counts every linked child.",
    },
  ];
}

export const appliedInterviews: Challenge[] = domains.flatMap((domain) =>
  drills(domain).map((drill, index) => ({
    id: `applied-${domain.dataset}-${drill.code}`,
    title: `${domain.title} · ${drill.title}`,
    datasetId: domain.dataset,
    datasetVersion: 1,
    kind: "read",
    difficulty:
      index < 2 ? "beginner" : index > 8 ? "advanced" : "intermediate",
    prompt: drill.prompt,
    reference: drill.query,
    hint: drill.hint,
    explanation: drill.explanation,
    ordered: drill.ordered,
  })),
);

export const appliedLessons: Lesson[] = domains.flatMap((domain) => {
  const first = drills(domain);
  const second = drills(domain, true);
  return [first, second].flatMap((items, groupIndex) =>
    items.map((drill, index) => ({
      title: `${domain.title} · ${drill.title}${groupIndex && drill.title === first[index].title ? " (extension)" : ""}`,
      dataset: domain.dataset,
      topic: drill.topic,
      objective: drill.prompt,
      example: (groupIndex ? first : second)[index].query + ";",
      explanation: drill.explanation,
      practice: drill.prompt + " " + drill.hint,
      answer: drill.query + ";",
    })),
  );
});

export function appliedFixture(dataset: DatasetId) {
  return domains.find((domain) => domain.dataset === dataset)?.variation ?? "";
}
