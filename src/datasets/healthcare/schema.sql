CREATE TABLE departments (id integer PRIMARY KEY, name text NOT NULL);
CREATE TABLE patients (id integer PRIMARY KEY, alias text NOT NULL);
CREATE TABLE doctors (id integer PRIMARY KEY, department_id integer REFERENCES departments, alias text NOT NULL);
CREATE TABLE appointments (id integer PRIMARY KEY, patient_id integer REFERENCES patients, doctor_id integer REFERENCES doctors, visit_date date NOT NULL);
CREATE TABLE treatments (id integer PRIMARY KEY, appointment_id integer REFERENCES appointments, code text NOT NULL);
CREATE TABLE prescriptions (id integer PRIMARY KEY, treatment_id integer REFERENCES treatments, label text NOT NULL);
CREATE TABLE invoices (id integer PRIMARY KEY, appointment_id integer REFERENCES appointments, amount numeric(12,2) CHECK (amount >= 0));
CREATE TABLE payments (id integer PRIMARY KEY, invoice_id integer REFERENCES invoices, amount numeric(12,2) CHECK (amount >= 0));
