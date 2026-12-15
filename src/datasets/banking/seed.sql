INSERT INTO customers SELECT n, 'Customer ' || n FROM generate_series(1,45) n;
INSERT INTO branches SELECT n, 'Branch ' || n FROM generate_series(1,6) n;
INSERT INTO account_types SELECT n, 'Type ' || n FROM generate_series(1,3) n;
INSERT INTO accounts SELECT n, 1 + n % 45, 1 + n % 6, 1 + n % 3, 105.35 * n FROM generate_series(1,80) n;
INSERT INTO transactions SELECT n, 1 + n % 80, (n % 44 - 22) * 3.25, DATE '2025-01-01' + n % 45 FROM generate_series(1,360) n;
INSERT INTO loans SELECT n, 1 + n % 45, n * 800 FROM generate_series(1,20) n;
INSERT INTO repayments SELECT n, 1 + n % 20, n * 17 FROM generate_series(1,50) n;
