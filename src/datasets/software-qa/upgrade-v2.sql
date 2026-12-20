INSERT INTO public.projects (id, name)
VALUES (10001,'Checkout'), (10002,'Reporting'), (10003,'Notifications');
INSERT INTO public.releases (id, project_id, version)
SELECT 10000 + n, 10001 + (n - 1) % 3, CASE WHEN n <= 3 THEN '1.0' ELSE '1.1' END
FROM generate_series(1, 6) n;
INSERT INTO public.builds (id, release_id, built_on)
SELECT 10000 + n, 10001 + (n - 1) / 3, DATE '2025-06-01' + (n - 1) * 3
FROM generate_series(1, 18) n;
INSERT INTO public.testers (id, name)
SELECT 10000 + n, 'QA analyst ' || n FROM generate_series(1, 9) n;
INSERT INTO public.test_cases (id, project_id, title)
SELECT 10000 + n, 10001 + (n - 1) / 16,
       (ARRAY['Validation','Permissions','Recovery','Accessibility'])[1 + (n - 1) % 4] || ' scenario ' || n
FROM generate_series(1, 48) n;
INSERT INTO public.test_runs (id, build_id, tester_id)
SELECT 10000 + n, 10001 + (n - 1) / 6, 10001 + (n - 1) % 9
FROM generate_series(1, 108) n;

-- Each run executes the sixteen cases belonging to its own project.
WITH executions AS (
  SELECT row_number() OVER (ORDER BY r.id, c.id) AS n, r.id AS run_id, c.id AS case_id
  FROM public.test_runs r JOIN public.builds b ON b.id = r.build_id
  JOIN public.releases v ON v.id = b.release_id
  JOIN public.test_cases c ON c.project_id = v.project_id
  WHERE r.id BETWEEN 10001 AND 10108 AND c.id BETWEEN 10001 AND 10048
)
INSERT INTO public.test_results (id, run_id, case_id, passed)
SELECT 10000 + n, run_id, case_id, n % 9 <> 0 FROM executions;

INSERT INTO public.defects (id, result_id, severity)
SELECT 10000 + n, 10000 + n * 9, CASE WHEN n % 4 = 0 THEN 'high' ELSE 'low' END
FROM generate_series(1, 192) n WHERE n % 3 <> 0;

-- Deliberate staging issues include duplicate addresses, missing values and inconsistent statuses.
INSERT INTO public.customer_staging (id, email, display_name, expected_amount, paid_amount,
                                     status, prior_status, tester_id, api_status)
SELECT 10000 + n,
       CASE n % 12 WHEN 1 THEN ' Trial' || (n / 12) || '@example.test '
                   WHEN 2 THEN 'trial' || (n / 12) || '@EXAMPLE.TEST'
                   WHEN 3 THEN NULL ELSE 'qa' || n || '@example.test' END,
       CASE WHEN n % 12 = 4 THEN '' ELSE 'Test account ' || n END,
       25 + n, CASE n % 12 WHEN 5 THEN NULL WHEN 6 THEN n + 17 ELSE 25 + n END,
       CASE n % 12 WHEN 7 THEN 'unknown' WHEN 8 THEN 'new' ELSE 'paid' END,
       CASE WHEN n % 12 = 8 THEN 'paid' ELSE 'new' END,
       CASE WHEN n % 12 = 9 THEN -1 ELSE 10001 + (n - 1) % 9 END,
       CASE WHEN n % 12 = 10 THEN 'pending' ELSE 'paid' END
FROM generate_series(1, 96) n;
