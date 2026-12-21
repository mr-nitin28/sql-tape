import type { Domain } from "./domains";

export type Task = [
  title: string,
  prompt: string,
  sql: string,
  hint: string,
  explanation: string,
  ordered?: boolean,
];
export type Section = [
  topic: string,
  context: string,
  source: string,
  tasks: Task[],
];

export function patterns(d: Domain): Section[] {
  const {
    parent: p,
    left: [a, l],
    right: [b, r],
    metric: m,
    segment: g,
    unit: u,
    cutoff: k,
    event: e,
    owner: o,
    amount: v,
  } = d;
  const pool = `WITH samples AS (
  ${d.pool}
)`;
  const feed = `WITH events AS (
  ${d.feed}
)`;
  const sets = `WITH lhs(ref) AS (
  ${l}
), rhs(ref) AS (
  ${r}
)`;
  const totals = `, counts AS (
  SELECT p.id, COALESCE(l.n,0) AS a, COALESCE(r.n,0) AS b
  FROM ${p} p
  LEFT JOIN (SELECT ref, COUNT(*) AS n FROM lhs GROUP BY ref) l ON l.ref = p.id
  LEFT JOIN (SELECT ref, COUNT(*) AS n FROM rhs GROUP BY ref) r ON r.ref = p.id
)`;
  const daily = `, daily AS (
  SELECT day, SUM(value) AS total FROM events GROUP BY day
)`;
  const monthly = `, monthly AS (
  SELECT DATE_TRUNC('month', day)::date AS month, SUM(value) AS total
  FROM events GROUP BY 1
)`;
  const sequence = `PARTITION BY owner ORDER BY day, id`;
  const byDate = `${d.feedRule} For each ${o}, use date then ${e} ID in ascending order.`;
  const criteria = `Work with ${p}. Compare ${a} and ${b} linked to each parent ID.`;
  return [
    [
      "Joins & sets",
      criteria,
      sets,
      [
        [
          `Both kinds of activity on ${p}`,
          `Return each ID with both ${a} and ${b}, once per ID.`,
          `SELECT ref AS id FROM lhs
INTERSECT
SELECT ref FROM rhs
ORDER BY id`,
          `Find the IDs in each set before combining them.`,
          `INTERSECT removes repeated IDs and keeps only those present on both sides. Joining raw rows would multiply matches.`,
        ],
        [
          `${p} with only ${a}`,
          `Return distinct IDs with ${a} but no ${b}.`,
          `SELECT ref AS id FROM lhs
EXCEPT
SELECT ref FROM rhs
ORDER BY id`,
          `Start from the IDs linked to ${a}, then subtract the other set.`,
          `EXCEPT returns each remaining ID once. A parent missing both activities never enters the first set.`,
        ],
        [
          `Activity counts for ${p}`,
          `For every ID, return the ID, number of ${a} and number of ${b}. Report missing counts as zero.`,
          `${totals}
SELECT id, a AS first_count, b AS second_count FROM counts ORDER BY id`,
          "Aggregate each side separately before joining to the parent.",
          `A parent with two rows on each side would produce four rows in a direct join. Each grouped subquery contributes at most one row per parent.`,
        ],
        [
          `Coverage matrix for ${p}`,
          `Group IDs by whether they have ${a} and whether they have ${b}. Return those two booleans and the number of parents for each observed combination.`,
          `SELECT EXISTS (SELECT FROM lhs WHERE ref = p.id) AS has_first,
       EXISTS (SELECT FROM rhs WHERE ref = p.id) AS has_second,
       COUNT(*) AS parents
FROM ${p} p
GROUP BY 1,2 ORDER BY 1,2`,
          "Use two independent existence checks as grouping keys.",
          "EXISTS converts each relationship into one boolean. Counting parent rows then gives the number in each observed cell, even when a relationship repeats.",
        ],
        [
          `Activity split across ${p}`,
          `Return one row with the number of ${a}, number of ${b} and number of distinct IDs across either source. Count each child record.`,
          `SELECT COUNT(*) FILTER (WHERE side = 1) AS first_count,
       COUNT(*) FILTER (WHERE side = 2) AS second_count,
       COUNT(DISTINCT ref) AS active_ids
FROM (
  SELECT ref, 1 AS side FROM lhs
  UNION ALL
  SELECT ref, 2 FROM rhs
) activity`,
          "Stack the two sources with a marker for their origin.",
          "UNION ALL preserves duplicate activity. DISTINCT belongs only inside the parent count.",
        ],
        [
          `One-sided activity on ${p}`,
          `Find IDs present in exactly one set. Return ID and the text '${a}' or '${b}' for the matching side.`,
          `SELECT COALESCE(l.ref,r.ref) AS id,
       CASE WHEN l.ref IS NULL THEN '${b}' ELSE '${a}' END AS source
FROM (SELECT DISTINCT ref FROM lhs) l
FULL JOIN (SELECT DISTINCT ref FROM rhs) r ON l.ref = r.ref
WHERE l.ref IS NULL OR r.ref IS NULL
ORDER BY id`,
          "Look for a missing side after a full outer join.",
          "Deduplicating first keeps one row per ID. A full join retains both kinds of unmatched row, and COALESCE recovers the populated key.",
        ],
        [
          `Overlap rate for ${p}`,
          `Among IDs with ${a}, what percentage also have ${b}? Return a single percentage rounded to two decimal places, or NULL for an empty denominator.`,
          `SELECT ROUND(100.0 * COUNT(*) FILTER (
  WHERE EXISTS (SELECT FROM rhs WHERE rhs.ref = l.ref)
) / NULLIF(COUNT(*),0), 2) AS overlap_pct
FROM (SELECT DISTINCT ref FROM lhs) l`,
          "Build the denominator from distinct IDs in the first source.",
          "The first source defines eligibility. Testing the second with EXISTS gives each eligible ID exactly one vote. NULLIF handles an empty first source.",
        ],
        [
          `Net activity on ${p}`,
          `Where ${a} outnumber ${b}, return ID and the difference between the two counts. Sort by difference descending, then ID ascending.`,
          `${totals}
SELECT id, a - b AS surplus FROM counts
WHERE a > b ORDER BY surplus DESC, id`,
          "Compare the counts after replacing absent groups with zero.",
          "Grouping before subtraction avoids duplicate joins. The ID resolves ties when two parents have the same difference.",
          true,
        ],
        [
          `Most active ${p}`,
          `Rank active IDs by the combined count of ${a} and ${b}. Return ID, combined count and dense rank for the top three distinct counts, including ties.`,
          `${totals}, ranked AS (
  SELECT id, a+b AS activity, DENSE_RANK() OVER (ORDER BY a+b DESC) AS pos
  FROM counts WHERE a+b > 0
)
SELECT * FROM ranked WHERE pos <= 3 ORDER BY pos,id`,
          "Keep the ID out of the ranking expression so ties survive.",
          "DENSE_RANK assigns one position to each distinct positive total. Filtering on that rank can return more than three IDs.",
        ],
        [
          `Paired capacity of ${p}`,
          `Pair one row of ${a} with one row of ${b} per ID until one side runs out. Return total complete pairs and total leftover rows across the dataset.`,
          `${totals}
SELECT SUM(LEAST(a,b)) AS pairs, SUM(ABS(a-b)) AS leftover FROM counts`,
          "Decide the capacity per ID before summing across IDs.",
          "The smaller count caps the number of possible pairs for each parent. The absolute difference counts everything left unmatched.",
        ],
      ],
    ],
    [
      "Grouping",
      d.poolRule,
      pool,
      [
        [
          `${g} profile for ${m}`,
          `For each ${g}, return its name, ${u} count, minimum, maximum and average ${m}. Round the average to two decimals.`,
          `SELECT segment, COUNT(*) AS n, MIN(value) AS lowest, MAX(value) AS highest,
       ROUND(AVG(value),2) AS mean
FROM samples GROUP BY segment ORDER BY segment`,
          "Group on the displayed name, then use aggregate functions for the other columns.",
          `Each ${u} contributes one value. The range describes the extremes and the average uses all observations before rounding.`,
        ],
        [
          `Above the overall ${m} mean`,
          `Return each ${g} whose average exceeds the overall row average. Show its name and average rounded to two decimals.`,
          `SELECT segment, ROUND(AVG(value),2) AS mean FROM samples
GROUP BY segment HAVING AVG(value) > (SELECT AVG(value) FROM samples)
ORDER BY segment`,
          "Compare the grouped average to a scalar subquery in HAVING.",
          "The overall average weights individual rows equally. An average of group averages would instead give small groups equal weight with large ones.",
        ],
        [
          `Frequent ${m} bands`,
          `Divide each ${m} by ${k} and round down to get a band number. Return ${g} name, band number and frequency for bands with two or more rows in that group.`,
          `SELECT segment, FLOOR(value::numeric/${k}) AS band, COUNT(*) AS frequency FROM samples
GROUP BY 1,2 HAVING COUNT(*) >= 2 ORDER BY 1,2`,
          "Group by both the label and the result of FLOOR.",
          "Floor division assigns values at the boundary to the next band. HAVING tests the frequency of each band after grouping.",
        ],
        [
          `Breadth of ${m} values`,
          `For each ${g} show its name, number of distinct values and number of observations beyond the first copy of each value.`,
          `SELECT segment, COUNT(DISTINCT value) AS distinct_values,
       COUNT(*) - COUNT(DISTINCT value) AS repeats
FROM samples GROUP BY segment ORDER BY segment`,
          "The first occurrence of every distinct value accounts for one row.",
          "Subtract the distinct count from the row count. A value occurring four times contributes three extras.",
        ],
        [
          `High and low ${m} totals`,
          `Return ${g} name, sum below ${k} and sum at or above ${k}. Use zero for a missing side.`,
          `SELECT segment, COALESCE(SUM(value) FILTER (WHERE value < ${k}),0) AS low,
       COALESCE(SUM(value) FILTER (WHERE value >= ${k}),0) AS high
FROM samples GROUP BY segment ORDER BY segment`,
          "Filter the two aggregates independently so every group survives.",
          "A WHERE clause would exclude one side from both sums. FILTER partitions the rows at the exact boundary and COALESCE fills an empty sum.",
        ],
        [
          `${g} share of total ${m}`,
          `Return each ${g} and its percentage of the sum across all rows, rounded to two decimals. Use NULL when the overall sum is zero.`,
          `SELECT segment, ROUND(100.0 * SUM(value) /
       NULLIF(SUM(SUM(value)) OVER (),0),2) AS share_pct
FROM samples GROUP BY segment ORDER BY segment`,
          "Apply a window sum to the grouped totals.",
          "The inner SUM runs per group. The window calculation then sees one subtotal per group and forms a common denominator.",
        ],
        [
          `${m} subtotals and grand total`,
          `Return ${g} name, sum and row count by group, plus one overall row with a NULL name. Put the overall row last, with other rows in name order.`,
          `SELECT segment, SUM(value) AS total, COUNT(*) AS n FROM samples
GROUP BY ROLLUP(segment) ORDER BY segment NULLS LAST`,
          "A one-column rollup can add an overall group.",
          "ROLLUP computes both levels from the same observations. The NULL label represents the grand total.",
          true,
        ],
        [
          `Range leaders by ${g}`,
          `Which ${g} names have the widest ${m} range? Return name and range for every tie.`,
          `, spreads AS (
  SELECT segment, MAX(value) - MIN(value) AS spread FROM samples GROUP BY segment
)
SELECT * FROM spreads WHERE spread = (SELECT MAX(spread) FROM spreads)
ORDER BY segment`,
          "Compute one spread per group, then compare it with the largest spread.",
          "Maximum minus minimum measures the range. Matching the maximum instead of limiting the result preserves co-leaders.",
        ],
        [
          `Typical ${g} size`,
          `Group the ${g} names by their number of ${u} rows. Return group size and the number of groups of that size, smallest size first.`,
          `SELECT n, COUNT(*) AS groups FROM (
  SELECT segment, COUNT(*) AS n FROM samples GROUP BY segment
) sizes GROUP BY n ORDER BY n`,
          "Count twice, first by label and then by the resulting size.",
          "The intermediate relation has one row per group. Counting those rows at each size yields a frequency distribution.",
          true,
        ],
        [
          `${m} spread around the mean`,
          `For each ${g} return name, count strictly below its mean, count equal to its mean and count strictly above. Use the unrounded mean.`,
          `, measured AS (
  SELECT segment, value, AVG(value) OVER (PARTITION BY segment) AS mean
  FROM samples
)
SELECT segment, COUNT(*) FILTER (WHERE value < mean) AS below,
       COUNT(*) FILTER (WHERE value = mean) AS equal,
       COUNT(*) FILTER (WHERE value > mean) AS above
FROM measured GROUP BY segment ORDER BY segment`,
          "Use a window average before the final GROUP BY.",
          "The window keeps the original observations beside the mean. Three mutually exclusive comparisons then account for every observation.",
        ],
      ],
    ],
    [
      "Statistics",
      d.poolRule,
      pool,
      [
        [
          `Median ${m}`,
          `Return ${g} and the lower median ${m} in each group. For even sizes take the lower of the two middle values.`,
          `SELECT segment, PERCENTILE_DISC(0.5) WITHIN GROUP (ORDER BY value) AS median
FROM samples GROUP BY segment ORDER BY segment`,
          "Use a discrete percentile over the sorted observations.",
          "The discrete median picks an observed value at the 50% boundary. Interpolation could introduce a value absent from the data.",
        ],
        [
          `Middle half of ${m}`,
          `For each ${g} return name, discrete 25th percentile, discrete 75th percentile and their difference (upper minus lower).`,
          `, quartiles AS (
  SELECT segment, PERCENTILE_DISC(0.25) WITHIN GROUP (ORDER BY value) AS q1,
         PERCENTILE_DISC(0.75) WITHIN GROUP (ORDER BY value) AS q3
  FROM samples GROUP BY segment
)
SELECT *, q3-q1 AS iqr FROM quartiles ORDER BY segment`,
          "Compute both quartiles together, then reuse their aliases.",
          "The two cutoffs enclose the middle half of the ordered observations. Subtracting them produces the interquartile range.",
        ],
        [
          `Most common ${m}`,
          `For each ${g} return its name, most frequent value and frequency. Prefer the smaller value when frequencies tie.`,
          `SELECT DISTINCT ON (segment) segment, value, COUNT(*) AS frequency
FROM samples GROUP BY segment,value
ORDER BY segment, frequency DESC, value`,
          "Sort the counts within each group before keeping one row.",
          "DISTINCT ON keeps the first sorted row per name. The ascending value resolves equal frequencies.",
        ],
        [
          `Consistency of ${m}`,
          `For each ${g}, return name and the population standard deviation as a percentage of the mean. Round to two decimals and return NULL for a zero mean.`,
          `SELECT segment, ROUND(100 * STDDEV_POP(value) / NULLIF(AVG(value),0),2) AS cv_pct
FROM samples GROUP BY segment ORDER BY segment`,
          "Use the population version of standard deviation.",
          "Dividing by the mean puts differently sized groups on a comparable scale. NULLIF avoids division by zero.",
        ],
        [
          `${m} above the cutoff`,
          `For each ${g}, return name, count at or above ${k} and the percentage of rows that qualify, rounded to two decimals.`,
          `SELECT segment, COUNT(*) FILTER (WHERE value >= ${k}) AS qualifying,
       ROUND(100.0 * COUNT(*) FILTER (WHERE value >= ${k}) / COUNT(*),2) AS pct
FROM samples GROUP BY segment ORDER BY segment`,
          "Only the numerator should use the cutoff.",
          "Keeping all observations preserves the denominator. A decimal multiplier avoids integer division.",
        ],
        [
          `Cap the highest ${m} values`,
          `Within each ${g}, cap observations at its discrete 90th percentile. Return name, cap and total reduction from applying this cap.`,
          `, caps AS (
  SELECT segment, PERCENTILE_DISC(0.9) WITHIN GROUP (ORDER BY value) AS cap
  FROM samples GROUP BY segment
)
SELECT segment, cap, SUM(GREATEST(value-cap,0)) AS reduction
FROM samples JOIN caps USING(segment) GROUP BY segment,cap ORDER BY segment`,
          "Sum only the positive excess above each group's cap.",
          "The grouped threshold joins back to every observation. GREATEST turns all amounts below the cap into zero reductions.",
        ],
        [
          `${m} distance from target`,
          `Return ${g} name, average absolute distance from ${k} rounded to two decimals, and the largest absolute distance.`,
          `SELECT segment, ROUND(AVG(ABS(value-${k})),2) AS mean_distance,
       MAX(ABS(value-${k})) AS max_distance
FROM samples GROUP BY segment ORDER BY segment`,
          "Take the absolute value before averaging.",
          "Opposite deviations can cancel in an average of signed differences. Absolute distances measure how far the observations lie from the target.",
        ],
        [
          `${m} without the extremes`,
          `Exclude one smallest and one largest observation per ${g}, even when values tie. For groups with at least three rows return name and remaining average rounded to two decimals.`,
          `SELECT segment, ROUND((SUM(value)-MIN(value)-MAX(value))::numeric /
       (COUNT(*)-2),2) AS trimmed_mean
FROM samples GROUP BY segment HAVING COUNT(*) > 2 ORDER BY segment`,
          "Adjust the sum and the count together.",
          "Subtracting each extreme once preserves other tied observations. Requiring three rows leaves a positive denominator.",
        ],
        [
          `${m} quartile sizes`,
          `Split all rows into four nearly equal buckets ordered by ${m} then ${u} ID ascending. Give extra rows to earlier buckets. Return bucket number, count, minimum and maximum.`,
          `, buckets AS (
  SELECT value, NTILE(4) OVER (ORDER BY value,id) AS bucket FROM samples
)
SELECT bucket, COUNT(*) AS n, MIN(value) AS low, MAX(value) AS high
FROM buckets GROUP BY bucket ORDER BY bucket`,
          "NTILE assigns a bucket to every row before aggregation.",
          "Equal row counts may split ties across adjacent buckets. The unique ID makes the assignment repeatable.",
        ],
        [
          `Above the usual ${g} total`,
          `Return each ${g} with a total above the mean of group totals. Show name, total and difference above this mean rounded to two decimals.`,
          `, sums AS (
  SELECT segment, SUM(value) AS total FROM samples GROUP BY segment
), compared AS (
  SELECT *, AVG(total) OVER () AS benchmark FROM sums
)
SELECT segment,total,ROUND(total-benchmark,2) AS excess
FROM compared WHERE total > benchmark ORDER BY segment`,
          "Find one sum per group before calculating the benchmark.",
          "The average is taken across sums so each group contributes once. The outer filter compares unrounded values.",
        ],
      ],
    ],
    [
      "Ranking",
      d.poolRule,
      pool,
      [
        [
          `Top three by ${m}`,
          `Return the top three ${u} rows in each ${g}, or all if fewer. Show name, ID, value and position. Sort by name then position. Use higher values first, breaking ties by smaller ID.`,
          `, ranked AS (
  SELECT *, ROW_NUMBER() OVER (PARTITION BY segment ORDER BY value DESC,id) AS pos
  FROM samples
)
SELECT segment,id,value,pos FROM ranked WHERE pos <= 3 ORDER BY segment,pos`,
          "Give each observation a distinct position within its group.",
          "ROW_NUMBER assigns consecutive positions even when values tie. Filtering outside the window caps each group at three.",
          true,
        ],
        [
          `Second distinct ${m}`,
          `Return ${g} name and its second-highest distinct value, or NULL when there is only one value. Include every group.`,
          `, ranked AS (
  SELECT *, DENSE_RANK() OVER (PARTITION BY segment ORDER BY value DESC) AS pos
  FROM samples
)
SELECT segment, MAX(value) FILTER (WHERE pos=2) AS second_value
FROM ranked GROUP BY segment ORDER BY segment`,
          "Rank distinct values, then filter inside an aggregate.",
          "DENSE_RANK gives ties one rank without gaps. Filtering MAX instead of all rows keeps groups missing second place.",
        ],
        [
          `${m} leaders including ties`,
          `Return ${g} name, ${u} ID and value for every observation tied at the group maximum.`,
          `, leaders AS (
  SELECT *, MAX(value) OVER (PARTITION BY segment) AS peak FROM samples
)
SELECT segment,id,value FROM leaders WHERE value=peak ORDER BY segment,id`,
          "Attach the maximum to each detail row.",
          "A partitioned maximum repeats the benchmark without collapsing the group. Every matching ID survives the equality test.",
        ],
        [
          `Global position of each ${g} leader`,
          `Return one leader per ${g} with name, ${u} ID, value and global competition rank by value descending. Prefer the lowest ID locally. Global ties share a rank and leave gaps.`,
          `, ranked AS (
  SELECT *, RANK() OVER (ORDER BY value DESC) AS overall,
    ROW_NUMBER() OVER (PARTITION BY segment ORDER BY value DESC,id) AS local_pos
  FROM samples
)
SELECT segment,id,value,overall FROM ranked WHERE local_pos=1 ORDER BY segment`,
          "Calculate the global and local positions before filtering.",
          "RANK sees every observation. A separate ROW_NUMBER resolves ties only for selecting the local leader.",
        ],
        [
          `Nearest ${m} to ${k}`,
          `Return one ${u} per ${g} closest to ${k}. Show name, ID and value. Prefer the lower value, then smaller ID.`,
          `SELECT DISTINCT ON (segment) segment,id,value FROM samples
ORDER BY segment, ABS(value-${k}),value,id`,
          "Order within each group by absolute difference from the target.",
          "DISTINCT ON reads the first row according to the full tie policy. Including ID makes the chosen record unique.",
        ],
        [
          `${g} leaders by volume`,
          `Rank ${g} names by number of ${u} rows, largest first, using dense ranks. Show rank, name and count. Sort by rank then name.`,
          `SELECT DENSE_RANK() OVER (ORDER BY COUNT(*) DESC) AS pos, segment, COUNT(*) AS n
FROM samples GROUP BY segment ORDER BY pos,segment`,
          "Group first and put the count in the window's ORDER BY.",
          "The window ranks groups since aggregation has already happened. Sorting by name afterward preserves equal ranks.",
          true,
        ],
        [
          `First ${u} past half the total`,
          `Within each ${g}, accumulate ${m} from highest to lowest, breaking ties by ascending ID. Return name, ID and cumulative value at the first row reaching at least half the group total.`,
          `, running AS (
  SELECT *, SUM(value) OVER (PARTITION BY segment ORDER BY value DESC,id) AS subtotal,
    SUM(value) OVER (PARTITION BY segment) AS total FROM samples
)
SELECT DISTINCT ON (segment) segment,id,subtotal FROM running
WHERE 2*subtotal >= total ORDER BY segment,value DESC,id`,
          "Use two window sums, one ordered and one for the entire group.",
          "Doubling the subtotal tests the halfway mark without rounding. Keeping the first qualifying row identifies the crossing.",
        ],
        [
          `Largest step in ${m}`,
          `Compare consecutive distinct values in each ${g} from low to high. Return name and largest gap, or NULL if no pair exists.`,
          `, gaps AS (
  SELECT segment, value - LAG(value) OVER (PARTITION BY segment ORDER BY value) AS gap
  FROM (SELECT DISTINCT segment,value FROM samples) s
)
SELECT segment, MAX(gap) AS largest_gap FROM gaps GROUP BY segment ORDER BY segment`,
          "Remove duplicate values before using LAG.",
          "A singleton has no predecessor and therefore yields NULL. MAX ignores the initial missing gap when real gaps exist.",
        ],
        [
          `${u} closest to the group mean`,
          `Find the ${u} nearest the unrounded mean of its ${g}. Return name, ID and ${m}. Break ties by lower ID.`,
          `, scored AS (
  SELECT *, AVG(value) OVER (PARTITION BY segment) AS mean FROM samples
)
SELECT DISTINCT ON (segment) segment,id,value FROM scored
ORDER BY segment, ABS(value-mean),id`,
          "Calculate the partition mean in an inner query.",
          "The outer ordering can use the previously calculated mean. Absolute distance treats both sides of the mean equally.",
        ],
        [
          `Distinguish ${m} ties`,
          `For each ${g}, take the highest value. Return name, highest value, number of observations tied there and smallest ${u} ID among those ties.`,
          `SELECT DISTINCT ON (segment) segment,value,COUNT(*) AS ties, MIN(id) AS first_id
FROM samples GROUP BY segment,value ORDER BY segment,value DESC`,
          "Group by name and value first to keep the tie count.",
          "The aggregates summarize each peer group. Descending order puts the maximum peer group first within each name.",
        ],
      ],
    ],
    [
      "Dates",
      d.feedRule,
      feed,
      [
        [
          `Monthly ${e} report`,
          `For each active month return its first day as a date, number of ${e} rows, distinct ${o} count and total ${v}. Sort chronologically.`,
          `SELECT DATE_TRUNC('month',day)::date AS month, COUNT(*) AS n,
       COUNT(DISTINCT owner) AS owners, SUM(value) AS total
FROM events GROUP BY 1 ORDER BY 1`,
          "Use a month key that retains the year.",
          "DATE_TRUNC groups the entire month. Counting distinct owners separately prevents repeat activity from inflating participation.",
          true,
        ],
        [
          `Weekend ${e} activity`,
          `For each active year return the numeric year, weekday and weekend ${e} counts and weekend percentage rounded to two decimals. Saturday and Sunday are weekends.`,
          `SELECT EXTRACT(YEAR FROM day) AS year,
  COUNT(*) FILTER (WHERE EXTRACT(ISODOW FROM day) <= 5) AS weekday,
  COUNT(*) FILTER (WHERE EXTRACT(ISODOW FROM day) > 5) AS weekend,
  ROUND(100.0 * COUNT(*) FILTER (WHERE EXTRACT(ISODOW FROM day)>5)/COUNT(*),2) AS pct
FROM events GROUP BY 1 ORDER BY 1`,
          "ISO weekday numbers start at 1 on Monday.",
          "The filters put days 6 and 7 in the weekend bucket. The percentage uses the full year's row count.",
        ],
        [
          `Most recent fortnight of ${e} activity`,
          `Consider the latest date in the sample and the preceding 13 calendar days. Return each active ${o} ID, ${e} count and total ${v} in that period.`,
          `SELECT owner, COUNT(*) AS n, SUM(value) AS total FROM events
WHERE day >= (SELECT MAX(day)-13 FROM events)
GROUP BY owner ORDER BY owner`,
          "Anchor the range to the data's maximum date.",
          "Subtracting 13 from the last date yields 14 inclusive days. Using the system clock would make the exercise change over time.",
        ],
        [
          `Calendar span of ${e} activity`,
          `For every active ${o} return ID, first date, last date, inclusive calendar span in days and count of distinct active dates.`,
          `SELECT owner, MIN(day) AS first_day, MAX(day) AS last_day,
       MAX(day)-MIN(day)+1 AS span_days, COUNT(DISTINCT day) AS active_days
FROM events GROUP BY owner ORDER BY owner`,
          "Subtract dates and add one to include both endpoints.",
          "Two events on the same day add just one active date. The span also counts silent days between the endpoints.",
        ],
        [
          `Busiest ${e} day per month`,
          `For every active month return month start as a date, busiest day by ${e} count and that count. Prefer the earliest day when tied.`,
          `, days AS (
  SELECT DATE_TRUNC('month',day)::date AS month,day,COUNT(*) AS n
  FROM events GROUP BY 1,2
)
SELECT DISTINCT ON (month) month,day,n FROM days ORDER BY month,n DESC,day`,
          "Count by day, then sort those counts within the month.",
          "DISTINCT ON returns the leading daily count per month. An ascending date chooses the earliest tied day.",
        ],
        [
          `${e} activity by ISO week`,
          `For each active week starting on Monday, return its start date, distinct active days, total ${v} and average per active day rounded to two decimals.`,
          `${daily}
SELECT DATE_TRUNC('week',day)::date AS monday, COUNT(*) AS days,
       SUM(total) AS total, ROUND(AVG(total),2) AS daily_mean
FROM daily GROUP BY 1 ORDER BY 1`,
          "Create one row per day before averaging.",
          "A daily subtotal gives an active day one vote regardless of the event count. PostgreSQL's week starts on Monday.",
        ],
        [
          `First and second half of ${e} months`,
          `Return each month start date, total ${v} from days 1–15 and total from day 16 onward. Use zero for a missing half.`,
          `SELECT DATE_TRUNC('month',day)::date AS month,
  SUM(CASE WHEN EXTRACT(DAY FROM day)<=15 THEN value ELSE 0 END) AS early,
  SUM(CASE WHEN EXTRACT(DAY FROM day)>15 THEN value ELSE 0 END) AS late
FROM events GROUP BY 1 ORDER BY 1`,
          "Use two conditional sums with complementary boundaries.",
          "Each row contributes to exactly one half. ELSE 0 preserves the other subtotal even if a half has no activity.",
        ],
        [
          `${e} quarter-end runway`,
          `For each active quarter return its start date, final active date and number of days from that date to the end of that quarter.`,
          `, quarters AS (
  SELECT DATE_TRUNC('quarter',day)::date AS start_date,MAX(day) AS last_day
  FROM events GROUP BY 1
)
SELECT *, (start_date + INTERVAL '3 months')::date - 1 - last_day AS remaining
FROM quarters ORDER BY start_date`,
          "The day before the next quarter begins is the current quarter end.",
          "Calendar month arithmetic handles different quarter lengths. Subtracting two dates yields a whole number of days.",
        ],
        [
          `${o} cohorts by first ${e}`,
          `Group each ${o} by the month of its earliest ${e}. Return month start as a date, number of owners and count of those also active in a later month.`,
          `, spans AS (
  SELECT owner, MIN(DATE_TRUNC('month',day))::date AS cohort,
         MAX(DATE_TRUNC('month',day))::date AS last_month
  FROM events GROUP BY owner
)
SELECT cohort, COUNT(*) AS n, COUNT(*) FILTER (WHERE last_month>cohort) AS returned
FROM spans GROUP BY cohort ORDER BY cohort`,
          "Derive a first and last active month for each owner.",
          "Only a last month later than the first signals a return. Multiple events within the first month alone do not qualify.",
        ],
        [
          `Inactive ${e} dates`,
          `Between the first and last event dates, return every date with no ${e}. Sort oldest first.`,
          `, bounds AS (SELECT MIN(day) AS lo,MAX(day) AS hi FROM events)
SELECT lo+n AS missing_day
FROM bounds CROSS JOIN LATERAL GENERATE_SERIES(0,hi-lo) AS n
WHERE NOT EXISTS (SELECT FROM events WHERE day=lo+n) ORDER BY missing_day`,
          "Generate day offsets spanning the observed dates, then use an anti-join.",
          "The calendar supplies dates that are absent from the fact table. NOT EXISTS excludes any date with at least one event.",
          true,
        ],
      ],
    ],
    [
      "Windows",
      byDate,
      feed,
      [
        [
          `Opening ${e} per ${o}`,
          `Return ${o} ID, earliest ${e} ID, date and ${v}. Sort by owner ID.`,
          `SELECT DISTINCT ON (owner) owner,id,day,value FROM events ORDER BY owner,day,id`,
          "Begin the DISTINCT ON ordering with the owner.",
          "The remaining sort keys put the earliest event first and settle same-day ties by ID.",
          true,
        ],
        [
          `Latest ${e} with prior value`,
          `Return ${o} ID, most recent ${e} ID, its ${v} and the preceding value or NULL.`,
          `, history AS (
  SELECT *, LAG(value) OVER (${sequence}) AS previous FROM events
)
SELECT DISTINCT ON (owner) owner,id,value,previous FROM history
ORDER BY owner,day DESC,id DESC`,
          "Compute the previous value before choosing the latest event.",
          "LAG sees the whole chronological history. Reversing the final order brings the newest record to the front of each group.",
        ],
        [
          `Time to a second ${e}`,
          `For each ${o} with a second ${e}, return owner ID, second event ID and days since the first event. Allow zero days.`,
          `, numbered AS (
  SELECT *, ROW_NUMBER() OVER w AS pos, LAG(day) OVER w AS prior
  FROM events WINDOW w AS (${sequence})
)
SELECT owner,id,day-prior AS days FROM numbered WHERE pos=2 ORDER BY owner`,
          "Use the same chronological window for numbering and LAG.",
          "Position two always has a predecessor. Date subtraction gives zero for events sharing a day.",
        ],
        [
          `Largest break between ${e} records`,
          `For every ${o} with at least two events, return owner ID, largest gap in days and ID of the event ending that gap. For ties prefer the earliest ending event.`,
          `, gaps AS (
 SELECT *, day-LAG(day) OVER (${sequence}) AS gap FROM events
)
SELECT DISTINCT ON (owner) owner,gap,id FROM gaps WHERE gap IS NOT NULL
ORDER BY owner,gap DESC,day,id`,
          "Exclude the first row's missing gap before sorting.",
          "LAG measures adjacent events. Sorting by descending gap and then chronological keys selects a single representative per owner.",
        ],
        [
          `First three ${e} records combined`,
          `For each ${o} with at least three events return owner ID, third event ID and cumulative ${v} through that event.`,
          `, history AS (
 SELECT *, ROW_NUMBER() OVER w AS pos, SUM(value) OVER w AS subtotal
 FROM events WINDOW w AS (${sequence} ROWS UNBOUNDED PRECEDING)
)
SELECT owner,id,subtotal FROM history WHERE pos=3 ORDER BY owner`,
          "Compute the running sum first, then keep position three.",
          "The ordered frame ends at the current event. Requiring the third row automatically removes shorter histories.",
        ],
        [
          `Rolling ${e} average at last activity`,
          `For each ${o} return owner ID, last ${e} ID and mean ${v} across the latest three events, or all available if fewer. Round to two decimals.`,
          `, recent AS (
 SELECT *, AVG(value) OVER (${sequence} ROWS BETWEEN 2 PRECEDING AND CURRENT ROW) AS moving
 FROM events
)
SELECT DISTINCT ON (owner) owner,id,ROUND(moving,2) AS recent_mean
FROM recent ORDER BY owner,day DESC,id DESC`,
          "A three-row frame includes the current row and two predecessors.",
          "ROWS limits observations even if dates repeat. The latest row's frame naturally shortens when an owner has fewer than three events.",
        ],
        [
          `Change in ${v} since first ${e}`,
          `Return ${o} ID, first ${v}, last ${v} and last minus first for each active owner.`,
          `, endpoints AS (
 SELECT owner,FIRST_VALUE(value) OVER w AS first_value,LAST_VALUE(value) OVER w AS last_value
 FROM events WINDOW w AS (${sequence} ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING)
)
SELECT DISTINCT owner,first_value,last_value,last_value-first_value AS change
FROM endpoints ORDER BY owner`,
          "Extend the window frame to the end of each partition.",
          "Without UNBOUNDED FOLLOWING, LAST_VALUE often sees the current row. A full frame repeats the same endpoints, so DISTINCT yields one row per owner.",
        ],
        [
          `Successive ${e} increases`,
          `For each ${o} return its ID and the number of events where ${v} strictly exceeds the previous value. Include zero counts.`,
          `, moves AS (
 SELECT *, LAG(value) OVER (${sequence}) AS previous FROM events
)
SELECT owner, COUNT(*) FILTER (WHERE value>previous) AS increases
FROM moves GROUP BY owner ORDER BY owner`,
          "Compare values to LAG inside a filtered count.",
          "The first comparison is unknown and equal values are excluded. Applying the filter inside COUNT keeps owners with no increases.",
        ],
        [
          `${e} changes on a new date`,
          `For each ${o}, return its ID and the count of adjacent event pairs with different dates and different ${v} values.`,
          `, pairs AS (
 SELECT *, LEAD(day) OVER w AS next_day, LEAD(value) OVER w AS next_value
 FROM events WINDOW w AS (${sequence})
)
SELECT owner,COUNT(*) FILTER (WHERE day<>next_day AND value<>next_value) AS changes
FROM pairs GROUP BY owner ORDER BY owner`,
          "LEAD can return the next date and the next value using one named window.",
          "Counting only pairs where both comparisons succeed ignores the final row and changes that occur within the same day.",
        ],
        [
          `Largest ${e} versus its peers`,
          `For each ${o} with two or more events return owner ID, highest ${v} and average of the other values rounded to two decimals. Remove just one maximum.`,
          `SELECT owner, MAX(value) AS peak,
       ROUND((SUM(value)-MAX(value))::numeric/(COUNT(*)-1),2) AS peer_mean
FROM events GROUP BY owner HAVING COUNT(*)>1 ORDER BY owner`,
          "Subtract a single peak from the total and reduce the denominator by one.",
          "The aggregate identity avoids a self-join. Other occurrences of the same maximum still contribute to the peer average.",
        ],
      ],
    ],
    [
      "Reporting",
      d.feedRule,
      feed,
      [
        [
          `${e} month-over-month movement`,
          `Return month start date, total ${v} and change from the previous active month. Show NULL for the first change and sort chronologically.`,
          `${monthly}
SELECT month,total,total-LAG(total) OVER (ORDER BY month) AS change
FROM monthly ORDER BY month`,
          "Use LAG on a monthly result, skipping months without rows.",
          "Each input to LAG is one monthly sum. No default is supplied for the first month, so its change stays NULL.",
          true,
        ],
        [
          `Year-to-date ${e} totals`,
          `Return month start date, total ${v} and cumulative calendar-year total for each active month, in chronological order.`,
          `${monthly}
SELECT month,total,SUM(total) OVER (PARTITION BY EXTRACT(YEAR FROM month) ORDER BY month) AS ytd
FROM monthly ORDER BY month`,
          "Reset a running sum at each year boundary.",
          "Partitioning by year starts January independently. Monthly aggregation ensures one window step per active month.",
          true,
        ],
        [
          `Running peak of daily ${e} totals`,
          `For each active day return date, daily total ${v} and the highest daily total so far, including that day. Sort by date.`,
          `${daily}
SELECT day,total,MAX(total) OVER (ORDER BY day) AS peak FROM daily ORDER BY day`,
          "Take a running maximum of daily sums.",
          "Ordering a MAX window by date restricts the frame to the history so far. Later peaks cannot leak into earlier rows.",
          true,
        ],
        [
          `Trailing week of ${e} activity`,
          `For every active day return date and total ${v} over that day and the previous six calendar days. Sort by date.`,
          `${daily}
SELECT day,SUM(total) OVER (ORDER BY day RANGE BETWEEN INTERVAL '6 days' PRECEDING AND CURRENT ROW) AS week_total
FROM daily ORDER BY day`,
          "Use a RANGE frame on the date instead of counting rows.",
          "Seven active rows can span many weeks. A date interval ensures even sparse activity respects the seven-day boundary.",
          true,
        ],
        [
          `${e} calendar gaps by month`,
          `For every active month return month start as a date, total calendar days in the month and number of inactive days. Use the full calendar month even at the ends of the sample.`,
          `, coverage AS (
 SELECT DATE_TRUNC('month',day)::date AS month, COUNT(DISTINCT day) AS active
 FROM events GROUP BY 1
), lengths AS (
 SELECT *, (month + INTERVAL '1 month')::date - month AS days FROM coverage
)
SELECT month,days,days-active AS inactive FROM lengths ORDER BY month`,
          "Subtract distinct active dates from the calendar length.",
          "The next month's first day minus the current month's first day gives the exact month length, including leap years.",
        ],
        [
          `${e} concentration by ${o}`,
          `For each active month return the month start date, ${o} ID with the largest monthly sum of ${v}, and that sum. Break ties by lowest owner ID.`,
          `SELECT DISTINCT ON (DATE_TRUNC('month',day)::date)
  DATE_TRUNC('month',day)::date AS month,owner,SUM(value) AS total
FROM events GROUP BY 1,owner ORDER BY 1,total DESC,owner`,
          "Aggregate by month and owner together before picking a leader.",
          "One large event need not lead the monthly totals. Ordering the grouped sums identifies the highest combined value.",
        ],
        [
          `Peak weekday for ${e} totals`,
          `For each active year return numeric year, ISO weekday (Monday is 1) with the highest average daily total ${v}, and that average rounded to two decimals. Ignore inactive dates and prefer the lowest weekday for exact ties.`,
          `${daily}, weekdays AS (
 SELECT EXTRACT(YEAR FROM day) AS yr, EXTRACT(ISODOW FROM day) AS dow, AVG(total) AS mean
 FROM daily GROUP BY 1,2
)
SELECT DISTINCT ON (yr) yr,dow,ROUND(mean,2) AS daily_mean
FROM weekdays ORDER BY yr,mean DESC,dow`,
          "Preserve the unrounded average for the comparison.",
          "First aggregate by day, then average days of each weekday. The display rounds the winning value only after the ranking is defined.",
        ],
        [
          `Recurring ${o} activity by ${e} month`,
          `For every active month return month start date and count of distinct ${o} IDs active both that month and the immediately preceding calendar month. Include zeros.`,
          `, active AS (
 SELECT DISTINCT DATE_TRUNC('month',day)::date AS month,owner FROM events
)
SELECT a.month, COUNT(b.owner) AS returning_owners
FROM active a LEFT JOIN active b ON b.owner=a.owner AND b.month=a.month-INTERVAL '1 month'
GROUP BY a.month ORDER BY a.month`,
          "Self-join distinct owner-month pairs at an exact one-month offset.",
          "The left join preserves first months. Counting matched owners excludes missing months and avoids multiplying repeat events.",
        ],
        [
          `Consecutive ${e} dates`,
          `Return every uninterrupted run of active calendar dates, including single days. Show start, end and days in the run in ascending start order.`,
          `${daily}, islands AS (
 SELECT day,day-(ROW_NUMBER() OVER (ORDER BY day))::int AS block FROM daily
)
SELECT MIN(day) AS start_day, MAX(day) AS end_day, COUNT(*) AS days
FROM islands GROUP BY block ORDER BY start_day`,
          "Subtract a consecutive row number from each distinct date.",
          "The date and row number increase together until a day is skipped. The difference therefore identifies each contiguous run.",
          true,
        ],
        [
          `${e} monthly first-day contribution`,
          `For every active month return month start date, first active date, that day's total ${v} and total for the rest of that month.`,
          `${daily}, parts AS (
 SELECT day,total,DATE_TRUNC('month',day)::date AS month FROM daily
)
SELECT DISTINCT ON (month) month,day,total,SUM(total) OVER (PARTITION BY month)-total AS rest
FROM parts ORDER BY month,day`,
          "Calculate the full monthly total before choosing the first active date.",
          "The window sum includes all active days. Subtracting the earliest day's amount leaves exactly the other days, including zero for a single-day month.",
        ],
      ],
    ],
    [
      "Text & lists",
      d.poolRule,
      pool,
      [
        [
          `${g} labels by initial`,
          `For each uppercase initial of a trimmed ${g} name, return the initial, number of distinct names and total ${u} count.`,
          `SELECT UPPER(LEFT(TRIM(segment),1)) AS initial,COUNT(DISTINCT segment) AS names,COUNT(*) AS n
FROM samples GROUP BY 1 ORDER BY 1`,
          "Normalize the initial before grouping.",
          "The initial can cover several names. DISTINCT counts labels while COUNT(*) measures all observations.",
        ],
        [
          `${g} name directory`,
          `Group ${g} names by trimmed character length. Show the length and a comma-space separated list of distinct original names in alphabetical order.`,
          `SELECT LENGTH(TRIM(segment)) AS chars, STRING_AGG(DISTINCT segment, ', ' ORDER BY segment) AS names
FROM samples GROUP BY 1 ORDER BY 1`,
          "Order the strings inside the aggregate.",
          "Removing duplicates inside STRING_AGG prevents repeated names. LENGTH counts characters after removing outer spaces.",
        ],
        [
          `First word of each ${g}`,
          `Group by the lowercase first word of the trimmed ${g} name, splitting on spaces. Return word, row count and sum of ${m}.`,
          `SELECT LOWER(SPLIT_PART(TRIM(segment),' ',1)) AS word,COUNT(*) AS n,SUM(value) AS total
FROM samples GROUP BY 1 ORDER BY 1`,
          "Extract token one and normalize its case.",
          "Using the transformed label as the grouping key combines different names sharing a first word while preserving every observation.",
        ],
        [
          `${g} search keys`,
          `Turn each ${g} name into a lowercase search key by replacing each run of spaces with one hyphen after trimming. Return key, smallest ${u} ID and highest ${m} per key.`,
          `SELECT REGEXP_REPLACE(LOWER(TRIM(segment)),' +','-','g') AS search_key,
 MIN(id) AS first_id,MAX(value) AS peak FROM samples GROUP BY 1 ORDER BY 1`,
          "Use a global regular expression replacement.",
          "A space followed by + matches one or more spaces. The global flag handles all word boundaries before grouping.",
        ],
        [
          `${g} names with digits`,
          `Group names by whether they contain at least one digit. Return the boolean, distinct ${g} count and average ${m} rounded to two decimals for each observed group.`,
          `SELECT segment ~ '[0-9]' AS has_digits,COUNT(DISTINCT segment) AS names,ROUND(AVG(value),2) AS mean
FROM samples GROUP BY 1 ORDER BY 1`,
          "A regular expression match can be a grouping key.",
          "The match produces a boolean for each label. The mean still uses individual observations, including repeated labels.",
        ],
        [
          `First three ${u} IDs as text`,
          `For each ${g}, return the name and up to three smallest ${u} IDs joined by a slash in ascending numeric order.`,
          `, selected AS (
 SELECT *,ROW_NUMBER() OVER (PARTITION BY segment ORDER BY id) AS pos FROM samples
)
SELECT segment,STRING_AGG(id::text,'/' ORDER BY id) AS ids
FROM selected WHERE pos<=3 GROUP BY segment ORDER BY segment`,
          "Rank numbers before converting them to text.",
          "The window selects three observations per group. Sorting inside STRING_AGG by the numeric ID avoids placing 10 before 2.",
        ],
        [
          `${g} labels above target`,
          `Return a single alphabetical list of distinct ${g} names with at least one ${m} of ${k} or more. Separate names with a vertical bar and no spaces.`,
          `SELECT STRING_AGG(DISTINCT segment,'|' ORDER BY segment) AS names
FROM samples WHERE value >= ${k}`,
          "Filter the observations first, then deduplicate names within the list.",
          "The threshold applies to individual observations. Aggregating without GROUP BY produces the requested single output row.",
        ],
        [
          `Longest ${g} names`,
          `Return every ${g} tied for greatest character length. Show original name, character length and number of ${u} rows.`,
          `SELECT segment,LENGTH(segment) AS chars, COUNT(*) AS n
FROM samples WHERE LENGTH(segment)=(SELECT MAX(LENGTH(segment)) FROM samples)
GROUP BY segment ORDER BY segment`,
          "Find the maximum length independently of the label order.",
          "A scalar maximum lets all names of the target length pass. Grouping afterward counts the records under each name.",
        ],
        [
          `Masked ${g} summary`,
          `For each ${g} keep its first two characters and replace every remaining character with an asterisk. Group by masked text and return the mask, distinct name count and total ${m}.`,
          `SELECT RPAD(LEFT(segment,2),LENGTH(segment),'*') AS mask,
 COUNT(DISTINCT segment) AS names,SUM(value) AS total FROM samples GROUP BY 1 ORDER BY 1`,
          "Pad the retained prefix back to the original length.",
          "RPAD fills the remaining character positions. Grouping after masking merges labels that now look identical.",
        ],
        [
          `${g} labels in value order`,
          `Return one comma-space separated list of ${g} names, ordered by total ${m} descending and then name ascending. Include each name once.`,
          `SELECT STRING_AGG(segment,', ' ORDER BY total DESC,segment) AS leaderboard
FROM (SELECT segment,SUM(value) AS total FROM samples GROUP BY segment) s`,
          "Compute one total per name before building the string.",
          "Ordering within STRING_AGG makes the list stable even if the database changes the input row order.",
        ],
      ],
    ],
    [
      "Data preparation",
      d.poolRule,
      pool,
      [
        [
          `First ${u} per value`,
          `Keep the smallest ${u} ID per ${g} and distinct ${m}. Return name, value and chosen ID.`,
          `SELECT segment,value,MIN(id) AS kept_id FROM samples
GROUP BY segment,value ORDER BY segment,value`,
          "Treat name and value as a composite deduplication key.",
          "MIN chooses a stable survivor for each pair. No physical row order is assumed.",
        ],
        [
          `${m} value bands`,
          `Classify ${m} as 'low' below ${k}, 'mid' from ${k} up to but excluding ${k * 2}, and 'high' otherwise. Return each present band, row count and sum.`,
          `SELECT CASE WHEN value<${k} THEN 'low' WHEN value<${k * 2} THEN 'mid' ELSE 'high' END AS band,
 COUNT(*) AS n,SUM(value) AS total FROM samples GROUP BY 1 ORDER BY 1`,
          "Order CASE branches from the smallest upper bound to the largest.",
          "Once the first comparison fails the next branch already has a lower bound. A single CASE keeps all observations mutually exclusive.",
        ],
        [
          `${g} coverage of target bands`,
          `For every ${g}, count rows below ${k} and rows at or above it. Return name, band ('low' or 'high') and count as two rows per name, including zeros.`,
          `SELECT s.segment,b.band,COUNT(x.id) AS n
FROM (SELECT DISTINCT segment FROM samples) s
CROSS JOIN (VALUES ('low'),('high')) b(band)
LEFT JOIN samples x ON x.segment=s.segment AND (x.value<${k})=(b.band='low')
GROUP BY s.segment,b.band ORDER BY 1,2`,
          "Build a grid of observed labels and both possible band names.",
          "CROSS JOIN supplies even the absent combinations. Counting a matched ID instead of all rows makes an unmatched cell zero.",
        ],
        [
          `${m} above a peer average`,
          `For each ${g} with at least two observations, return its name and count of rows strictly above the average of all other rows in that group.`,
          `, peers AS (
 SELECT segment,value,AVG(value) OVER (
   PARTITION BY segment ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING EXCLUDE CURRENT ROW
 ) AS peer_mean FROM samples
)
SELECT segment, COUNT(*) FILTER (WHERE value>peer_mean) AS above
FROM peers WHERE peer_mean IS NOT NULL GROUP BY segment ORDER BY segment`,
          "A window frame can exclude the current row while keeping tied peers.",
          "Removing one observation at a time gives an independent benchmark for each row. A one-row group has no peer average.",
        ],
        [
          `One ${u} per ${g} over target`,
          `For every ${g} show its name, smallest ${u} ID whose ${m} is at least ${k}, and the matching value. Keep both detail fields NULL when no row qualifies.`,
          `SELECT s.segment, matched.id,matched.value
FROM (SELECT DISTINCT segment FROM samples) s
LEFT JOIN LATERAL (
  SELECT id,value FROM samples x
  WHERE x.segment=s.segment AND value>=${k} ORDER BY id LIMIT 1
) matched ON TRUE ORDER BY s.segment`,
          "Use a left lateral join to look up one qualifying record per name.",
          "The correlated lookup orders eligible records by ID. The outer join preserves names without qualifying observations.",
        ],
        [
          `${g} totals as rows`,
          `Return three rows per ${g} with name, statistic ('min', 'max' or 'sum') and its numeric ${m} value. Include all three even if values match.`,
          `, stats AS (
 SELECT segment, MIN(value) AS lo,MAX(value) AS hi,SUM(value) AS total
 FROM samples GROUP BY segment
)
SELECT segment,stat,amount FROM stats
CROSS JOIN LATERAL (VALUES ('min',lo),('max',hi),('sum',total)) v(stat,amount)
ORDER BY 1,2`,
          "Unpivot the three grouped aggregates with a VALUES list.",
          "The lateral row constructor can reference the current group's columns. A separate label preserves equal numeric results.",
        ],
      ],
    ],
  ];
}
