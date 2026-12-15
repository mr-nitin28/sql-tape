CREATE TABLE plans (
  id integer PRIMARY KEY,
  name text UNIQUE NOT NULL,
  monthly_price numeric(10,2) NOT NULL CHECK (monthly_price > 0)
);
CREATE TABLE customers (
  id integer PRIMARY KEY,
  region text NOT NULL,
  signed_up date NOT NULL
);
CREATE TABLE subscriptions (
  id integer PRIMARY KEY,
  customer_id integer NOT NULL REFERENCES customers,
  plan_id integer NOT NULL REFERENCES plans,
  started_on date NOT NULL,
  ended_on date CHECK (ended_on > started_on)
);
CREATE TABLE invoices (
  id integer PRIMARY KEY,
  subscription_id integer NOT NULL REFERENCES subscriptions,
  issued_on date NOT NULL,
  amount numeric(10,2) NOT NULL CHECK (amount > 0),
  UNIQUE (subscription_id, issued_on)
);
CREATE TABLE payments (
  id integer PRIMARY KEY,
  invoice_id integer NOT NULL REFERENCES invoices,
  attempted_on date NOT NULL,
  amount numeric(10,2) NOT NULL CHECK (amount > 0),
  status text NOT NULL CHECK (status IN ('captured', 'failed'))
);
CREATE INDEX payments_invoice_idx ON payments (invoice_id);
CREATE INDEX subscriptions_customer_idx ON subscriptions (customer_id);
