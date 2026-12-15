-- Keep current salaries and historic v1 exercises intact.
UPDATE salary_history SET salary = salary * 0.90 WHERE effective_on < DATE '2024-01-01';
INSERT INTO salary_history
SELECT emp_id, DATE '2024-01-01', salary FROM employees
WHERE hired_on < DATE '2024-01-01' AND salary IS NOT NULL;

CREATE TABLE skills (
  skill_id integer PRIMARY KEY,
  name text NOT NULL UNIQUE
);
CREATE TABLE employee_skills (
  emp_id integer REFERENCES employees,
  skill_id integer REFERENCES skills,
  proficiency integer NOT NULL CHECK (proficiency BETWEEN 1 AND 5),
  assessed_on date,
  PRIMARY KEY (emp_id, skill_id)
);

INSERT INTO skills VALUES
  (1, 'SQL'), (2, 'Python'), (3, 'Test automation'), (4, 'Recruiting'),
  (5, 'Project planning'), (6, 'Data visualization'), (7, 'Accessibility');

INSERT INTO employee_skills VALUES
  (101,1,5,'2025-01-02'), (101,2,5,'2025-01-02'), (101,5,4,'2025-01-02'),
  (102,1,5,'2025-01-04'), (102,3,5,'2025-01-05'), (102,5,3,NULL),
  (103,1,4,'2025-01-05'), (103,3,5,'2025-01-06'), (104,2,4,'2025-01-07'),
  (106,4,5,'2025-01-03'), (106,5,4,'2025-01-03'), (107,1,3,NULL),
  (108,1,3,'2025-01-08'), (108,3,3,NULL), (109,6,4,'2025-01-09'),
  (110,4,3,'2025-01-10'), (111,2,3,'2025-01-10'), (112,3,2,NULL);
