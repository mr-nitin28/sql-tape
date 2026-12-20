INSERT INTO public.departments (id, name)
VALUES (10001,'Computing'), (10002,'Economics'), (10003,'Design'), (10004,'Languages');

INSERT INTO public.teachers (id, department_id, name)
SELECT 10000 + n, 10001 + (n - 1) % 4, 'Tutor ' || n FROM generate_series(1, 12) n;

INSERT INTO public.courses (id, teacher_id, title)
SELECT 10000 + n, 10001 + (n - 1) % 12,
       (ARRAY['Databases','Markets','Typography','Writing'])[1 + (n - 1) % 4] || ' ' || (1 + (n - 1) / 4)
FROM generate_series(1, 24) n;

INSERT INTO public.students (id, name, admitted_on)
SELECT 10000 + n, 'Learner ' || lpad(n::text, 3, '0'), DATE '2025-07-01' + n % 30
FROM generate_series(1, 180) n;

INSERT INTO public.enrollments (id, student_id, course_id)
SELECT 10001 + (n - 1) * 3 + k, 10000 + n, 10001 + (n * 5 + k * 7) % 24
FROM generate_series(1, 180) n CROSS JOIN generate_series(0, 2) k;

INSERT INTO public.exams (id, course_id, scheduled_on)
SELECT 10000 + n + 24 * k, 10000 + n, DATE '2025-09-01' + n % 12 + k * 70
FROM generate_series(1, 24) n CROSS JOIN generate_series(0, 1) k;

-- Two assessments per enrollment. A pending mark stays NULL, distinct from zero.
WITH assessments AS (
  SELECT row_number() OVER (ORDER BY e.id, x.id) AS n, e.student_id, x.id AS exam_id
  FROM public.enrollments e JOIN public.exams x ON x.course_id = e.course_id
  WHERE e.id BETWEEN 10001 AND 10540 AND x.id BETWEEN 10001 AND 10048
)
INSERT INTO public.results (id, student_id, exam_id, marks)
SELECT 10000 + n, student_id, exam_id,
       CASE WHEN n % 45 = 0 THEN 100 WHEN n % 16 = 0 THEN NULL
            WHEN n % 97 = 0 THEN 0 ELSE 35 + (n * 17) % 65 END
FROM assessments;
