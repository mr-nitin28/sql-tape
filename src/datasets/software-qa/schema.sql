CREATE TABLE projects (id integer PRIMARY KEY, name text NOT NULL UNIQUE);
CREATE TABLE releases (id integer PRIMARY KEY, project_id integer NOT NULL REFERENCES projects, version text NOT NULL);
CREATE TABLE builds (id integer PRIMARY KEY, release_id integer NOT NULL REFERENCES releases, built_on date NOT NULL);
CREATE TABLE testers (id integer PRIMARY KEY, name text NOT NULL);
CREATE TABLE test_cases (id integer PRIMARY KEY, project_id integer NOT NULL REFERENCES projects, title text NOT NULL);
CREATE TABLE test_runs (id integer PRIMARY KEY, build_id integer NOT NULL REFERENCES builds, tester_id integer NOT NULL REFERENCES testers);
CREATE TABLE test_results (id integer PRIMARY KEY, run_id integer NOT NULL REFERENCES test_runs, case_id integer NOT NULL REFERENCES test_cases, passed boolean NOT NULL);
CREATE TABLE defects (id integer PRIMARY KEY, result_id integer NOT NULL REFERENCES test_results, severity text NOT NULL CHECK (severity IN ('low','high')));
CREATE TABLE customer_staging (id integer PRIMARY KEY, email text, display_name text, expected_amount numeric(12,2), paid_amount numeric(12,2), status text, prior_status text, tester_id integer, api_status text);
