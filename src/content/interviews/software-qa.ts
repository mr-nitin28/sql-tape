import type { Task } from "./patterns";

export const cases: Task[] = [
  [
    "Untriaged failures by build",
    "For each build with failed results lacking a defect return build ID and count of those results.",
    `SELECT
  t.build_id,
  COUNT(*) AS untriaged
FROM test_results r
  JOIN test_runs t ON t.id = r.run_id
WHERE NOT r.passed
  AND NOT EXISTS (
    SELECT 1 FROM defects d
    WHERE d.result_id = r.id
  )
GROUP BY 1
ORDER BY 1`,
    "Apply the absence check at result level.",
    "A defect linked to another result in the same run cannot cover this failure. Count only unmatched failures.",
  ],
  [
    "Pass rate by release",
    "For each release with results return release ID, project ID, version and percentage of results that passed rounded to two decimals.",
    `SELECT
  v.id,
  v.project_id,
  v.version,
  ROUND(
    100.0 * COUNT(*) FILTER (
      WHERE x.passed
    ) / COUNT(*),
    2
  ) AS pct
FROM releases v
  JOIN builds b ON b.release_id = v.id
  JOIN test_runs t ON t.build_id = b.id
  JOIN test_results x ON x.run_id = t.id
GROUP BY v.id
ORDER BY 1`,
    "Use the release ID because version strings may repeat across projects.",
    "The join path assigns each execution to its release. A filtered count retains failed executions in the denominator.",
  ],
  [
    "Duplicate contact records",
    "Trim and lowercase each non-null staging email. Return normalized address, number of records and smallest record ID for addresses appearing more than once.",
    `SELECT
  LOWER(TRIM(email)) AS address,
  COUNT(*) AS n,
  MIN(id) AS first_id
FROM customer_staging
WHERE email IS NOT NULL
GROUP BY 1
HAVING COUNT(*) > 1
ORDER BY 1`,
    "Normalize before grouping.",
    "Different casing and leading or trailing spaces can hide duplicate addresses. The smallest ID identifies a stable first record.",
  ],
  [
    "Staging payment differences",
    "For staged rows marked paid with a missing or unequal payment return ID, expected amount and expected minus paid, treating missing payments as zero.",
    `SELECT
  id,
  expected_amount,
  expected_amount - COALESCE(paid_amount, 0) AS gap
FROM customer_staging
WHERE status = 'paid'
  AND paid_amount IS DISTINCT FROM expected_amount
ORDER BY 1`,
    "Use a comparison that handles missing values.",
    "IS DISTINCT FROM detects missing payments. COALESCE is used only when computing the displayed gap.",
  ],
  [
    "Unknown assigned testers",
    "Return every non-null tester ID in staging that has no matching tester, plus its number of staging records.",
    `SELECT
  s.tester_id,
  COUNT(*) AS n
FROM customer_staging s
  LEFT JOIN testers t ON t.id = s.tester_id
WHERE s.tester_id IS NOT NULL
  AND t.id IS NULL
GROUP BY 1
ORDER BY 1`,
    "Distinguish a missing assignment from an invalid ID.",
    "A failed left join identifies both cases, so the additional filter excludes unassigned rows.",
  ],
  [
    "Flaky test cases",
    "Find cases that have both passed and failed. Return case ID, pass count and failure count.",
    `SELECT
  case_id,
  COUNT(*) FILTER (
    WHERE passed
  ) AS passes,
  COUNT(*) FILTER (
    WHERE NOT passed
  ) AS failures
FROM test_results
GROUP BY case_id
HAVING BOOL_OR(passed)
  AND BOOL_OR(NOT passed)
ORDER BY 1`,
    "Check both possible outcomes in HAVING.",
    "Two independent boolean aggregates require evidence for each outcome. The filtered counts then quantify the split.",
  ],
  [
    "High severity by tester",
    "Return tester name and count of high severity defects attached to that tester's runs. Show only testers with at least one such defect.",
    `SELECT
  u.name,
  COUNT(*) AS defects
FROM testers u
  JOIN test_runs t ON t.tester_id = u.id
  JOIN test_results x ON x.run_id = t.id
  JOIN defects d ON d.result_id = x.id
WHERE d.severity = 'high'
GROUP BY u.id
ORDER BY u.id`,
    "Follow defects back through result and run to the tester.",
    "The final grain is a tester. Filtering by severity before grouping counts only the requested defects.",
  ],
  [
    "Latest build per project",
    "Return project ID, release ID, build ID and date of the latest build per project. Prefer the higher build ID on equal dates.",
    `SELECT DISTINCT
  ON (v.project_id) v.project_id,
  v.id AS release_id,
  b.id AS build_id,
  b.built_on
FROM releases v
  JOIN builds b ON b.release_id = v.id
ORDER BY v.project_id,
  b.built_on DESC,
  b.id DESC`,
    "Order across all releases within a project.",
    "Release numbers can repeat or sort differently from dates. The build timestamp and tie-breaker identify the desired record.",
  ],
  [
    "API disagreement rate",
    "For each staging status return status, record count and percentage whose API status differs, rounded to two decimals. Treat a missing API status as distinct from a present status.",
    `SELECT
  status,
  COUNT(*) AS n,
  ROUND(
    100.0 * COUNT(*) FILTER (
      WHERE status IS DISTINCT FROM api_status
    ) / COUNT(*),
    2
  ) AS pct
FROM customer_staging
GROUP BY status
ORDER BY status`,
    "Keep all records as the denominator for their status.",
    "A null-safe comparison catches missing API values. The filtered aggregate counts differences without excluding matches.",
  ],
  [
    "Build case coverage",
    "For each build with results return build ID, number of distinct cases executed and additional executions after the first per case.",
    `SELECT
  t.build_id,
  COUNT(DISTINCT r.case_id) AS cases,
  COUNT(*) - COUNT(DISTINCT r.case_id) AS repeats
FROM test_runs t
  JOIN test_results r ON r.run_id = t.id
GROUP BY t.build_id
ORDER BY 1`,
    "Compare execution volume with unique case coverage.",
    "Subtracting the number of cases removes exactly one execution per case, leaving reruns across the build.",
  ],
  [
    "Normalize staging emails",
    "For non-null staging emails that change after trimming and lowercasing, store the normalized email. Return ID and revised email for changed rows only.",
    `UPDATE customer_staging
SET email = LOWER(TRIM(email))
WHERE email <> LOWER(TRIM(email))
RETURNING id,
  email`,
    "Compare the existing address with its normalized version before writing.",
    "The inequality excludes already clean addresses and ignores NULL. RETURNING reveals exactly which records needed correction.",
  ],
  [
    "Escalate repeat failures",
    "Promote low severity defects to high if their case has at least three failed results across all runs. Return defect ID and new severity.",
    `UPDATE defects d
SET severity = 'high'
FROM test_results r
WHERE r.id = d.result_id
  AND d.severity = 'low'
  AND r.case_id IN (
    SELECT
      case_id
    FROM test_results
    WHERE NOT passed
    GROUP BY case_id
    HAVING COUNT(*) >= 3
  )
RETURNING d.id,
  d.severity`,
    "Identify repeatedly failing cases in a grouped subquery.",
    "The join maps each defect to its case. The original severity condition avoids returning already escalated records.",
  ],
  [
    "Purge duplicate contacts",
    "Delete duplicate staging records by trimmed lowercase email, retaining the smallest ID per normalized email. Ignore NULL addresses. Return deleted ID and original email.",
    `DELETE FROM customer_staging s
WHERE EXISTS (
    SELECT 1 FROM customer_staging x
    WHERE x.id < s.id
      AND LOWER(TRIM(x.email)) = LOWER(TRIM(s.email))
  )
RETURNING id,
  email`,
    "A duplicate has a smaller matching row.",
    "The self-correlated test keeps exactly the lowest ID. Ordinary equality never matches two NULL addresses.",
  ],
  [
    "Log an untracked failure",
    "Insert one high severity defect for the smallest failed result ID without a defect. Use the next defect ID. Return defect ID, result ID and severity.",
    `INSERT INTO defects (id, result_id, severity)
SELECT
  (
    SELECT
      MAX(id) + 1
    FROM defects
  ),
  r.id,
  'high'
FROM test_results r
WHERE NOT r.passed
  AND NOT EXISTS (
    SELECT 1 FROM defects d
    WHERE d.result_id = r.id
  )
ORDER BY r.id
LIMIT 1
RETURNING id,
  result_id,
  severity`,
    "Use an ordered anti-join as the row source for INSERT.",
    "The existence check protects tracked failures. Ordering before LIMIT ensures the earliest eligible ID is used.",
  ],
];
