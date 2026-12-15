INSERT INTO projects VALUES (1,'Atlas'),(2,'Beacon');
INSERT INTO releases VALUES (1,1,'1.0'),(2,2,'2.0');
INSERT INTO builds SELECT n, 1 + n % 2, DATE '2025-01-01' + n FROM generate_series(1,10) n;
INSERT INTO testers VALUES (1,'Test User A'),(2,'Test User B'),(3,'Test User C');
INSERT INTO test_cases SELECT n, 1 + n % 2, 'Regression ' || n FROM generate_series(1,20) n;
INSERT INTO test_runs SELECT n, 1 + n % 10, 1 + n % 3 FROM generate_series(1,50) n;
INSERT INTO test_results SELECT n, 1 + n % 50, 1 + n % 20, n % 8 <> 0 FROM generate_series(1,500) n;
INSERT INTO defects SELECT n, n * 8, CASE WHEN n % 3 = 0 THEN 'high' ELSE 'low' END FROM generate_series(1,12) n;
INSERT INTO customer_staging VALUES
  (1,'duplicate@example.test','Account A',50,50,'paid','new',1,'paid'),
  (2,'DUPLICATE@example.test','Account B',70,10,'paid','new',99,'new'),
  (3,NULL,'',0,NULL,'new','paid',NULL,'new'),
  (4,'clean@example.test','Account D',20,20,'paid','new',2,'paid'),
  (5,'extra@example.test','Account E',20,21,'broken','new',3,'new');
