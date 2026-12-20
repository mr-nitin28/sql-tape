-- Fictional aliases and training codes only.
INSERT INTO public.departments (id, name)
VALUES (10001,'North Clinic'), (10002,'South Clinic'), (10003,'Outpatients'),
       (10004,'Day Care'), (10005,'Diagnostics'), (10006,'Follow-up');

INSERT INTO public.doctors (id, department_id, alias)
SELECT 10000 + n, 10001 + (n - 1) % 6, 'Training clinician ' || n FROM generate_series(1, 24) n;
INSERT INTO public.patients (id, alias)
SELECT 10000 + n, 'Training patient ' || lpad(n::text, 3, '0') FROM generate_series(1, 180) n;

-- The last twelve patients have no appointments.
INSERT INTO public.appointments (id, patient_id, doctor_id, visit_date)
SELECT 10001 + (n - 1) * 3 + k, 10000 + n, 10001 + (n * 7 + k) % 24,
       DATE '2025-05-01' + (n * 11) % 80 + k * 42
FROM generate_series(1, 168) n CROSS JOIN generate_series(0, 2) k;

INSERT INTO public.treatments (id, appointment_id, code)
SELECT 10000 + n, 10000 + n, 'Practice code ' || (1 + n % 11)
FROM generate_series(1, 504) n WHERE n % 3 <> 0;

INSERT INTO public.prescriptions (id, treatment_id, label)
SELECT 10000 + n, 10000 + n, 'Training label ' || (1 + n % 17)
FROM generate_series(1, 504) n WHERE n % 3 = 1;

INSERT INTO public.invoices (id, appointment_id, amount)
SELECT 10000 + n, 10000 + n, 25.75 + (n * 7) % 190
FROM generate_series(1, 504) n WHERE n % 6 <> 0;

-- Include unpaid visits, partial payments and settled invoices paid in two parts.
WITH bills AS (
  SELECT id, amount, id - 10000 AS n FROM public.invoices WHERE id BETWEEN 10001 AND 10504
)
INSERT INTO public.payments (id, invoice_id, amount)
SELECT 10000 + 2 * n - 1, id, CASE WHEN n % 6 IN (1,2) THEN trunc(amount / 2, 2) ELSE amount END
FROM bills WHERE n % 6 <> 5
UNION ALL
SELECT 10000 + 2 * n, id, amount - trunc(amount / 2, 2)
FROM bills WHERE n % 6 = 1;
