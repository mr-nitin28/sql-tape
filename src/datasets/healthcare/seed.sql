INSERT INTO departments SELECT n, 'Service ' || n FROM generate_series(1,12) n;
INSERT INTO patients SELECT n, 'Synthetic patient ' || n FROM generate_series(1,80) n;
INSERT INTO doctors SELECT n, 1 + n % 12, 'Synthetic doctor ' || n FROM generate_series(1,30) n;
INSERT INTO appointments SELECT n, 1 + n % 80, 1 + n % 30, DATE '2025-01-01' + n % 70 FROM generate_series(1,160) n;
INSERT INTO treatments SELECT n, 1 + n % 160, 'Training code ' || n % 9 FROM generate_series(1,130) n;
INSERT INTO prescriptions SELECT n, n, 'Training prescription ' || n % 12 FROM generate_series(1,70) n;
INSERT INTO invoices SELECT n, n, 18.15 * n FROM generate_series(1,85) n;
INSERT INTO payments SELECT n, n, 18.15 * n FROM generate_series(1,57) n;
