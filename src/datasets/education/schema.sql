CREATE TABLE departments (id integer PRIMARY KEY, name text NOT NULL);
CREATE TABLE students (id integer PRIMARY KEY, name text NOT NULL, admitted_on date NOT NULL);
CREATE TABLE teachers (id integer PRIMARY KEY, department_id integer REFERENCES departments, name text NOT NULL);
CREATE TABLE courses (id integer PRIMARY KEY, teacher_id integer REFERENCES teachers, title text NOT NULL);
CREATE TABLE enrollments (id integer PRIMARY KEY, student_id integer REFERENCES students, course_id integer REFERENCES courses);
CREATE TABLE exams (id integer PRIMARY KEY, course_id integer REFERENCES courses, scheduled_on date NOT NULL);
CREATE TABLE results (id integer PRIMARY KEY, student_id integer REFERENCES students, exam_id integer REFERENCES exams, marks integer CHECK (marks BETWEEN 0 AND 100));
