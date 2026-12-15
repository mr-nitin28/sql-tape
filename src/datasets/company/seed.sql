INSERT INTO departments VALUES (1,'Engineering'),(2,'QA'),(3,'HR'),(4,'Operations');
INSERT INTO employees VALUES
  (101,'Priya',1,NULL,85000,'2020-01-15'),
  (102,'Rahul',2,NULL,65000,'2021-04-12'),
  (103,'Neha',2,102,65000,'2022-07-01'),
  (104,'Aman',1,101,55000,'2023-02-10'),
  (105,'Kiran',NULL,NULL,NULL,'2024-06-01'),
  (106,'Riya',3,NULL,45000,'2024-06-01'),
  (107,'Arjun',1,101,42000,'2024-06-12'),
  (108,'Meera',2,102,40000,'2024-07-10'),
  (109,'Dev',1,101,38000,'2024-08-04'),
  (110,'Isha',3,106,37000,'2024-09-01'),
  (111,'Kabir',1,101,36000,'2024-10-14'),
  (112,'Sana',2,102,35000,'2024-11-02');
INSERT INTO locations VALUES (1,'Agra'),(2,'Pune'),(3,'Bengaluru');
INSERT INTO salary_grades VALUES (1,0,39999),(2,40000,59999),(3,60000,80000),(4,80001,150000);
INSERT INTO projects VALUES (1,'Atlas',1,1),(2,'Beacon',2,2),(3,'Cedar',3,3),(4,'Delta',1,2);
INSERT INTO assignments SELECT 1 + emp_id % 4, emp_id, 10 + emp_id % 21 FROM employees;
INSERT INTO attendance
SELECT emp_id, DATE '2025-01-01' + day, (day + emp_id) % 7 <> 0
FROM employees CROSS JOIN generate_series(0, 44) AS days(day);
INSERT INTO salary_history SELECT emp_id, hired_on, salary FROM employees WHERE salary IS NOT NULL;
