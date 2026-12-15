CREATE TABLE departments (dept_id integer PRIMARY KEY, name varchar(100) NOT NULL UNIQUE);
CREATE TABLE employees (
  emp_id integer PRIMARY KEY,
  name varchar(100) NOT NULL,
  dept_id integer REFERENCES departments(dept_id),
  manager_id integer REFERENCES employees(emp_id),
  salary numeric(12,2) CHECK (salary >= 0),
  hired_on date NOT NULL
);
CREATE TABLE locations (location_id integer PRIMARY KEY, city text NOT NULL UNIQUE);
CREATE TABLE salary_grades (grade_id integer PRIMARY KEY, minimum numeric NOT NULL, maximum numeric NOT NULL CHECK (maximum >= minimum));
CREATE TABLE projects (project_id integer PRIMARY KEY, name text NOT NULL, dept_id integer REFERENCES departments, location_id integer REFERENCES locations);
CREATE TABLE assignments (project_id integer REFERENCES projects, emp_id integer REFERENCES employees, hours integer NOT NULL CHECK (hours > 0), PRIMARY KEY (project_id, emp_id));
CREATE TABLE attendance (emp_id integer REFERENCES employees, work_date date NOT NULL, present boolean NOT NULL, PRIMARY KEY (emp_id, work_date));
CREATE TABLE salary_history (emp_id integer REFERENCES employees, effective_on date NOT NULL, salary numeric(12,2) NOT NULL CHECK (salary >= 0), PRIMARY KEY (emp_id, effective_on));
