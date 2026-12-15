CREATE TABLE customers (id integer PRIMARY KEY, name text NOT NULL);
CREATE TABLE branches (id integer PRIMARY KEY, name text NOT NULL);
CREATE TABLE account_types (id integer PRIMARY KEY, name text NOT NULL);
CREATE TABLE accounts (id integer PRIMARY KEY, customer_id integer REFERENCES customers, branch_id integer REFERENCES branches, type_id integer REFERENCES account_types, balance numeric(14,2) NOT NULL);
CREATE TABLE transactions (id integer PRIMARY KEY, account_id integer REFERENCES accounts, amount numeric(14,2) NOT NULL, posted_on date NOT NULL);
CREATE TABLE loans (id integer PRIMARY KEY, customer_id integer REFERENCES customers, principal numeric(14,2) CHECK (principal > 0));
CREATE TABLE repayments (id integer PRIMARY KEY, loan_id integer REFERENCES loans, amount numeric(12,2) NOT NULL);
