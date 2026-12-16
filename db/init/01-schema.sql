-- Sample "field operations" business: regions, customers, technicians, jobs, invoices, tickets.
CREATE TABLE regions (
  id   SMALLINT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);

CREATE TABLE customers (
  id         SERIAL PRIMARY KEY,
  name       TEXT NOT NULL,
  email      TEXT NOT NULL,
  phone      TEXT,
  tax_id     TEXT,
  region_id  SMALLINT NOT NULL REFERENCES regions(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE technicians (
  id        SERIAL PRIMARY KEY,
  name      TEXT NOT NULL,
  email     TEXT NOT NULL UNIQUE,
  region_id SMALLINT NOT NULL REFERENCES regions(id)
);

CREATE TABLE jobs (
  id            SERIAL PRIMARY KEY,
  customer_id   INT NOT NULL REFERENCES customers(id),
  technician_id INT REFERENCES technicians(id),
  region_id     SMALLINT NOT NULL REFERENCES regions(id),
  title         TEXT NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('open','in_progress','done','cancelled')),
  due_date      DATE NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE invoices (
  id          SERIAL PRIMARY KEY,
  customer_id INT NOT NULL REFERENCES customers(id),
  job_id      INT REFERENCES jobs(id),
  region_id   SMALLINT NOT NULL REFERENCES regions(id),
  amount      NUMERIC(12,2) NOT NULL,
  status      TEXT NOT NULL CHECK (status IN ('paid','unpaid','overdue')),
  issued_at   DATE NOT NULL,
  due_at      DATE NOT NULL
);

CREATE TABLE tickets (
  id            SERIAL PRIMARY KEY,
  customer_id   INT NOT NULL REFERENCES customers(id),
  technician_id INT REFERENCES technicians(id),
  region_id     SMALLINT NOT NULL REFERENCES regions(id),
  subject       TEXT NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('open','pending','closed')),
  priority      TEXT NOT NULL CHECK (priority IN ('low','medium','high')),
  opened_at     TIMESTAMPTZ NOT NULL
);

-- Indexes on every column the connector allows as a filter or sort.
CREATE INDEX idx_customers_region   ON customers(region_id);
CREATE INDEX idx_customers_name     ON customers(name);
CREATE INDEX idx_jobs_customer      ON jobs(customer_id);
CREATE INDEX idx_jobs_region_status ON jobs(region_id, status, due_date);
CREATE INDEX idx_jobs_technician    ON jobs(technician_id);
CREATE INDEX idx_invoices_customer  ON invoices(customer_id);
CREATE INDEX idx_invoices_status    ON invoices(status, amount);
CREATE INDEX idx_invoices_region    ON invoices(region_id);
CREATE INDEX idx_tickets_tech_stat  ON tickets(technician_id, status, opened_at);
CREATE INDEX idx_tickets_region     ON tickets(region_id);
