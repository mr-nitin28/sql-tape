import type { Task } from "./patterns";

export const cases: Task[] = [
  [
    "Pending grades by course",
    "Return course ID, number of result rows and count still awaiting a mark for courses with at least one pending mark.",
    `SELECT
  e.course_id,
  COUNT(*) AS results,
  COUNT(*) - COUNT(r.marks) AS pending
FROM exams e
  JOIN results r ON r.exam_id = e.id
GROUP BY e.course_id
HAVING COUNT(*) > COUNT(r.marks)
ORDER BY 1`,
    "Compare COUNT(*) to the count of recorded marks.",
    "COUNT(marks) includes a zero but skips NULL. Subtracting it from the entire row count isolates ungraded work.",
  ],
  [
    "Pass rates by department",
    "For every department with graded results show its name and the percentage of non-null marks at least 50, rounded to two decimals.",
    `SELECT
  d.name,
  ROUND(
    100.0 * COUNT(*) FILTER (
      WHERE r.marks >= 50
    ) / COUNT(r.marks),
    2
  ) AS pct
FROM departments d
  JOIN teachers t ON t.department_id = d.id
  JOIN courses c ON c.teacher_id = t.id
  JOIN exams e ON e.course_id = c.id
  JOIN results r ON r.exam_id = e.id
GROUP BY d.id
HAVING COUNT(r.marks) > 0
ORDER BY d.id`,
    "Follow exams through courses and teachers. Count only recorded marks in the denominator.",
    "The denominator excludes pending grades. Filtering inside the numerator allows departments with no passes to return zero.",
  ],
  [
    "Student course load",
    "For each student enrolled in three or more distinct courses return student ID and course count.",
    `SELECT
  student_id,
  COUNT(DISTINCT course_id) AS courses
FROM enrollments
GROUP BY student_id
HAVING COUNT(DISTINCT course_id) >= 3
ORDER BY 1`,
    "Separate repeated enrollment rows from distinct courses.",
    "Counting distinct course IDs makes the threshold independent of repeated records.",
  ],
  [
    "Earliest exam after admission",
    "For each student with results on or after admission return student ID, first eligible exam date and days since admission. Include pending results.",
    `SELECT
  s.id,
  MIN(e.scheduled_on) AS first_exam,
  MIN(e.scheduled_on) - s.admitted_on AS days
FROM students s
  JOIN results r ON r.student_id = s.id
  JOIN exams e ON e.id = r.exam_id
WHERE e.scheduled_on >= s.admitted_on
GROUP BY s.id
ORDER BY 1`,
    "Use the result as evidence of the exam without testing marks.",
    "The date filter runs before MIN. The remaining earliest exam may still await a mark.",
  ],
  [
    "Teacher workload",
    "Return teacher ID, distinct courses taught and distinct enrolled student count for every teacher, including those with no courses.",
    `SELECT
  t.id,
  COUNT(DISTINCT c.id) AS courses,
  COUNT(DISTINCT n.student_id) AS students
FROM teachers t
  LEFT JOIN courses c ON c.teacher_id = t.id
  LEFT JOIN enrollments n ON n.course_id = c.id
GROUP BY t.id
ORDER BY 1`,
    "Keep the teacher as the preserved side of the joins.",
    "Distinct course and student counts prevent repeated enrollments from inflating either measure.",
  ],
  [
    "Perfect scores by examiner",
    "Return teacher ID and number of distinct students scoring 100 on an exam in that teacher's courses. Show only teachers with such students.",
    `SELECT
  c.teacher_id,
  COUNT(DISTINCT r.student_id) AS students
FROM courses c
  JOIN exams e ON e.course_id = c.id
  JOIN results r ON r.exam_id = e.id
WHERE r.marks = 100
GROUP BY c.teacher_id
ORDER BY 1`,
    "Trace each result through its exam.",
    "A student with several perfect results for the same teacher should contribute one to the teacher's total.",
  ],
  [
    "Last two grades",
    "For each student with two graded results or more return student ID, most recent mark and change from their previous mark. Order events by exam date then result ID ascending.",
    `WITH
  history AS (
    SELECT
      r.student_id,
      r.id,
      e.scheduled_on,
      r.marks,
      LAG(r.marks) OVER (
        PARTITION BY
          r.student_id
        ORDER BY e.scheduled_on,
          r.id
      ) AS prior
    FROM results r
      JOIN exams e ON e.id = r.exam_id
    WHERE r.marks IS NOT NULL
  )
SELECT DISTINCT
  ON (student_id) student_id,
  marks,
  marks - prior AS change
FROM history
WHERE prior IS NOT NULL
ORDER BY student_id,
  scheduled_on DESC,
  id DESC`,
    "Exclude ungraded rows before finding the previous mark.",
    "LAG compares consecutive graded attempts. Reversing the final sort chooses the latest attempt per student.",
  ],
  [
    "Courses with multiple exam dates",
    "For each course with exams on at least two dates return course ID, number of distinct exam dates and days from first to last exam.",
    `SELECT
  course_id,
  COUNT(DISTINCT scheduled_on) AS days_used,
  MAX(scheduled_on) - MIN(scheduled_on) AS span
FROM exams
GROUP BY course_id
HAVING COUNT(DISTINCT scheduled_on) > 1
ORDER BY 1`,
    "Two exams on one date still count as one date.",
    "Distinct dates determine eligibility. The difference of the extreme dates measures the full exam span.",
  ],
  [
    "Scores outside enrollment",
    "Find results for which the student has no enrollment in the exam's course. Return result ID, student ID and course ID.",
    `SELECT
  r.id,
  r.student_id,
  e.course_id
FROM results r
  JOIN exams e ON e.id = r.exam_id
WHERE NOT EXISTS (
    SELECT 1 FROM enrollments n
    WHERE n.student_id = r.student_id
      AND n.course_id = e.course_id
  )
ORDER BY 1`,
    "Correlate the absence test on both student and course.",
    "Joining exams first exposes the expected course. A match on only one key could validate an unrelated enrollment.",
  ],
  [
    "Department leaders by course count",
    "For each department with courses return department ID, teacher ID with the most courses and course count. Break ties by lowest teacher ID.",
    `SELECT DISTINCT
  ON (t.department_id) t.department_id,
  t.id,
  COUNT(*) AS n
FROM teachers t
  JOIN courses c ON c.teacher_id = t.id
GROUP BY t.id
ORDER BY t.department_id,
  n DESC,
  t.id`,
    "Count per teacher before choosing a department winner.",
    "The grouped query yields one row per teaching load. The ID tie-breaker makes the result deterministic.",
  ],
  [
    "Fill pending marks",
    "For pending results whose exam has graded work, set marks to the rounded exam mean. Return result ID and new mark.",
    `UPDATE results r
SET marks = s.mean
FROM (
    SELECT
      exam_id,
      ROUND(AVG(marks))::int AS mean
    FROM results
    GROUP BY exam_id
    HAVING COUNT(marks) > 0
  ) s
WHERE s.exam_id = r.exam_id
  AND r.marks IS NULL
RETURNING r.id,
  r.marks`,
    "Join one grouped mean per exam to pending results only.",
    "AVG excludes missing marks, while HAVING avoids writing a NULL back to exams with no graded work.",
  ],
  [
    "Moderate low marks",
    "Add three points to recorded marks below their own exam's original mean, capped at 100. Return result ID and new mark.",
    `UPDATE results r
SET marks = LEAST(100, marks + 3)
WHERE marks < (
    SELECT
      AVG(x.marks)
    FROM results x
    WHERE x.exam_id = r.exam_id
  )
RETURNING id,
  marks`,
    "Use a correlated exam-level average and a numeric ceiling.",
    "The comparison ignores pending marks. LEAST protects the score constraint after the adjustment.",
  ],
  [
    "Withdraw unmatched grades",
    "Delete results with no enrollment for that student and exam course. Return result ID and student ID.",
    `DELETE FROM results r USING exams e
WHERE r.exam_id = e.id
  AND NOT EXISTS (
    SELECT 1 FROM enrollments n
    WHERE n.student_id = r.student_id
      AND n.course_id = e.course_id
  )
RETURNING r.id,
  r.student_id`,
    "Use DELETE USING to obtain the exam's course.",
    "The nested absence check tests the exact enrollment pair. Only unmatched results are removed.",
  ],
  [
    "Schedule a follow-up exam",
    "Insert one exam for the course with the most enrollment rows, breaking ties by smallest course ID. Use the next exam ID and a date 14 days after the latest exam overall. Return ID, course ID and date.",
    `INSERT INTO exams (id, course_id, scheduled_on)
SELECT
  MAX(id) + 1,
  (
    SELECT
      course_id
    FROM enrollments
    GROUP BY course_id
    ORDER BY COUNT(*) DESC,
      course_id
    LIMIT 1
  ),
  MAX(scheduled_on) + 14
FROM exams
RETURNING id,
  course_id,
  scheduled_on`,
    "Keep the course ranking separate from the date calculation.",
    "The grouped enrollment lookup produces one course. The aggregate over exams supplies a single new ID and date.",
  ],
];
