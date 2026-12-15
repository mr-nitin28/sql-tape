INSERT INTO departments SELECT n, 'Department ' || n FROM generate_series(1,8) n;
INSERT INTO students SELECT n, 'Student ' || n, DATE '2024-09-01' + n % 15 FROM generate_series(1,90) n;
INSERT INTO teachers SELECT n, 1 + n % 8, 'Teacher ' || n FROM generate_series(1,24) n;
INSERT INTO courses SELECT n, n, 'Course ' || n FROM generate_series(1,24) n;
INSERT INTO enrollments SELECT n, 1 + n % 90, 1 + n % 24 FROM generate_series(1,240) n;
INSERT INTO exams SELECT n, 1 + n % 24, DATE '2025-03-01' + n % 6 FROM generate_series(1,48) n;
INSERT INTO results SELECT n, 1 + n % 90, 1 + n % 48, 35 + n % 66 FROM generate_series(1,260) n;
