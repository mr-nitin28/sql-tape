import type { Task } from "./patterns";

export const cases: Task[] = [
  [
    "Partially paid visits",
    "For each invoice with positive payments below its amount return invoice ID, total paid and balance due.",
    `SELECT
  i.id,
  SUM(p.amount) AS paid,
  i.amount - SUM(p.amount) AS due
FROM invoices i
  JOIN payments p ON p.invoice_id = i.id
GROUP BY i.id
HAVING SUM(p.amount) > 0
  AND SUM(p.amount) < i.amount
ORDER BY 1`,
    "Test payment totals after grouping by invoice.",
    "A split payment may settle the whole bill. Only the combined paid amount determines whether a balance remains.",
  ],
  [
    "Patients without visits",
    "Return patient ID and alias for patients with no appointment. Sort by alias then ID.",
    `SELECT
  p.id,
  p.alias
FROM patients p
WHERE NOT EXISTS (
    SELECT 1 FROM appointments a
    WHERE a.patient_id = p.id
  )
ORDER BY p.alias,
  p.id`,
    "Check for missing appointments using the patient key.",
    "A correlated absence test retains patients with zero visits even when other patients have multiple bookings.",
    true,
  ],
  [
    "Patients seeing multiple clinicians",
    "For each patient who has seen more than one doctor return patient ID, distinct doctor count and appointment count.",
    `SELECT
  patient_id,
  COUNT(DISTINCT doctor_id) AS doctors,
  COUNT(*) AS visits
FROM appointments
GROUP BY patient_id
HAVING COUNT(DISTINCT doctor_id) > 1
ORDER BY 1`,
    "Count both doctors and appointments at patient level.",
    "Distinct doctors measure breadth of care. Counting all rows captures repeat visits to those clinicians.",
  ],
  [
    "Treatment codes without prescriptions",
    "For each treatment code return its name and count of treatments having no linked prescription. Include only codes with such treatments.",
    `SELECT
  t.code,
  COUNT(*) AS n
FROM treatments t
WHERE NOT EXISTS (
    SELECT 1 FROM prescriptions p
    WHERE p.treatment_id = t.id
  )
GROUP BY t.code
ORDER BY 1`,
    "Test the individual treatment ID before grouping codes.",
    "A treatment code can recur on multiple visits. Filtering at treatment level avoids suppressing other visits using the same code.",
  ],
  [
    "Department patient reach",
    "Return each department name, number of distinct doctors with appointments and distinct patients seen. Include inactive departments.",
    `SELECT
  d.name,
  COUNT(DISTINCT a.doctor_id) AS doctors,
  COUNT(DISTINCT a.patient_id) AS patients
FROM departments d
  LEFT JOIN doctors t ON t.department_id = d.id
  LEFT JOIN appointments a ON a.doctor_id = t.id
GROUP BY d.id
ORDER BY d.id`,
    "Count both IDs from appointments on the nullable side of the join.",
    "Using the appointment's doctor key excludes doctors without bookings. LEFT JOIN preserves departments with neither measure.",
  ],
  [
    "Unbilled appointments",
    "For each doctor with unbilled visits return doctor ID, number of those visits and earliest such visit date.",
    `SELECT
  a.doctor_id,
  COUNT(*) AS visits,
  MIN(a.visit_date) AS earliest
FROM appointments a
  LEFT JOIN invoices i ON i.appointment_id = a.id
WHERE i.id IS NULL
GROUP BY a.doctor_id
ORDER BY 1`,
    "Use an anti-join against invoices.",
    "A missing invoice ID distinguishes an unbilled appointment from one with an unpaid invoice.",
  ],
  [
    "Collection totals by patient",
    "Return patient ID, amount billed and total received for each patient with invoices. Count every bill once and treat missing payments as zero.",
    `WITH
  paid AS (
    SELECT
      invoice_id,
      SUM(amount) AS total
    FROM payments
    GROUP BY invoice_id
  )
SELECT
  a.patient_id,
  SUM(i.amount) AS billed,
  SUM(COALESCE(p.total, 0)) AS received
FROM appointments a
  JOIN invoices i ON i.appointment_id = a.id
  LEFT JOIN paid p ON p.invoice_id = i.id
GROUP BY 1
ORDER BY 1`,
    "Summarize payments by invoice first.",
    "Grouping receipts before the patient total keeps the bill amount from repeating when there are two installments.",
  ],
  [
    "Visit gaps by patient",
    "For every patient with at least two appointments return patient ID and average days between successive visits rounded to two decimals. Order by date then appointment ID.",
    `WITH
  gaps AS (
    SELECT
      patient_id,
      visit_date - LAG(visit_date) OVER (
        PARTITION BY
          patient_id
        ORDER BY visit_date,
          id
      ) AS gap
    FROM appointments
  )
SELECT
  patient_id,
  ROUND(AVG(gap), 2) AS mean_days
FROM gaps
GROUP BY patient_id
HAVING COUNT(gap) > 0
ORDER BY 1`,
    "The first appointment has no previous date.",
    "LAG computes adjacent gaps and AVG ignores the initial NULL. Counting gaps removes single-visit patients.",
  ],
  [
    "Treatment coverage rate",
    "For each visit month return month start as a date and percentage of visits with at least one treatment rounded to two decimal places.",
    `SELECT
  DATE_TRUNC('month', a.visit_date)::date AS month,
  ROUND(
    100.0 * COUNT(*) FILTER (
      WHERE EXISTS (
          SELECT 1 FROM treatments t
          WHERE t.appointment_id = a.id
        )
    ) / COUNT(*),
    2
  ) AS pct
FROM appointments a
GROUP BY 1
ORDER BY 1`,
    "Test treatment presence without joining every treatment row.",
    "EXISTS contributes one boolean per appointment, so multiple treatments cannot change the denominator.",
  ],
  [
    "Largest bill by clinician",
    "For each doctor with invoices return doctor ID, highest non-null invoice ID by amount and its amount. Use the lowest ID for equal amounts.",
    `SELECT DISTINCT
  ON (a.doctor_id) a.doctor_id,
  i.id,
  i.amount
FROM appointments a
  JOIN invoices i ON i.appointment_id = a.id
WHERE i.amount IS NOT NULL
ORDER BY a.doctor_id,
  i.amount DESC,
  i.id`,
    "Resolve the doctor through the appointment.",
    "Descending invoice amount followed by ID selects a deterministic maximum for each clinician.",
  ],
  [
    "Discount untouched invoices",
    "Reduce the amount on invoices without any payment by 10%, rounded to cents. Return invoice ID and new amount.",
    `UPDATE invoices i
SET amount = ROUND(amount * 0.9, 2)
WHERE NOT EXISTS (
    SELECT 1 FROM payments p
    WHERE p.invoice_id = i.id
  )
RETURNING id,
  amount`,
    "Check for the absence of any payment row.",
    "The condition protects partially and fully paid invoices. The amount changes only in the isolated practice database.",
  ],
  [
    "Label inactive patients",
    "Append ' (inactive)' to the aliases of patients with no appointments, skipping aliases that already have that suffix. Return patient ID and alias.",
    `UPDATE patients p
SET alias = alias || ' (inactive)'
WHERE alias NOT LIKE '% (inactive)'
  AND NOT EXISTS (
    SELECT 1 FROM appointments a
    WHERE a.patient_id = p.id
  )
RETURNING id,
  alias`,
    "Combine an anti-join with a suffix check.",
    "The absence check selects patients without visits. The suffix guard makes repeated application safe for the labels.",
  ],
  [
    "Remove prescriptions on unpaid visits",
    "Delete prescriptions linked through a treatment to an appointment with an invoice but no payments on any invoice. Return prescription ID and treatment ID.",
    `DELETE FROM prescriptions p USING treatments t
WHERE p.treatment_id = t.id
  AND EXISTS (
    SELECT 1 FROM invoices i
    WHERE i.appointment_id = t.appointment_id
  )
  AND NOT EXISTS (
    SELECT 1 FROM invoices i
      JOIN payments x ON x.invoice_id = i.id
    WHERE i.appointment_id = t.appointment_id
  )
RETURNING p.id,
  p.treatment_id`,
    "Use the treatment as the bridge to appointments.",
    "One existence check requires a bill. A second excludes any receipt for this visit, including partial payments.",
  ],
  [
    "Settle the first unpaid bill",
    "Insert a payment for the entire amount of the smallest positive invoice by ID that has no payment records. Use the next payment ID. Return ID, invoice ID and amount.",
    `INSERT INTO payments (id, invoice_id, amount)
SELECT
  (
    SELECT
      MAX(id) + 1
    FROM payments
  ),
  i.id,
  i.amount
FROM invoices i
WHERE i.amount > 0
  AND NOT EXISTS (
    SELECT 1 FROM payments p
    WHERE p.invoice_id = i.id
  )
ORDER BY i.id
LIMIT 1
RETURNING id,
  invoice_id,
  amount`,
    "Order the eligible bills before limiting the insert source.",
    "The anti-join prevents double settlement. The scalar maximum gives the single inserted payment a fresh exercise ID.",
  ],
];
