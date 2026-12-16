SELECT setseed(0.42);  -- reproducible data

INSERT INTO regions VALUES (1,'East'),(2,'West'),(3,'North'),(4,'South');

-- 50 customers: first 10 have clean names (Acme Corp, Globex, ...), rest get a numeric suffix.
INSERT INTO customers (name, email, phone, tax_id, region_id, created_at)
SELECT
  (ARRAY['Acme Corp','Globex','Initech','Umbrella Ltd','Hooli','Stark Supply','Wayne Logistics',
         'Wonka Foods','Soylent Co','Cyberdyne'])[((n-1) % 10) + 1]
    || CASE WHEN n <= 10 THEN '' ELSE ' ' || (((n-1) / 10) + 1) END,
  'contact' || n || '@client' || n || '.example',
  '+1-555-01' || lpad(n::text, 2, '0'),
  'TAX-' || lpad((100000 + n * 37)::text, 7, '0'),
  ((n-1) % 4) + 1,
  now() - ((n * 9) || ' days')::interval
FROM generate_series(1, 50) n;

-- 8 technicians, 2 per region (ids 2r-1 and 2r belong to region r).
INSERT INTO technicians (name, email, region_id)
SELECT 'Tech ' || n, 'tech' || n || '@fieldops.example', ((n-1) / 2) + 1
FROM generate_series(1, 8) n;

-- 300 jobs; due dates spread across -30..+29 days so some are overdue.
INSERT INTO jobs (customer_id, technician_id, region_id, title, status, due_date, created_at)
SELECT
  c.id,
  2 * c.region_id - 1 + (n % 2),
  c.region_id,
  (ARRAY['HVAC service','Network install','Generator check','Panel upgrade','Camera setup'])[(n % 5) + 1]
    || ' #' || n,
  (ARRAY['open','in_progress','done','cancelled'])[(n % 4) + 1],
  current_date + ((n % 60) - 30),
  now() - ((n % 90) || ' days')::interval
FROM generate_series(1, 300) n
JOIN customers c ON c.id = ((n - 1) % 50) + 1;

-- 600 invoices.
INSERT INTO invoices (customer_id, job_id, region_id, amount, status, issued_at, due_at)
SELECT
  c.id,
  ((n - 1) % 300) + 1,
  c.region_id,
  round((random() * 9900 + 100)::numeric, 2),
  (ARRAY['paid','unpaid','overdue'])[(n % 3) + 1],
  current_date - ((n % 120) + 10),
  current_date - ((n % 120) + 10) + 30
FROM generate_series(1, 600) n
JOIN customers c ON c.id = ((n - 1) % 50) + 1;

-- 250 tickets.
INSERT INTO tickets (customer_id, technician_id, region_id, subject, status, priority, opened_at)
SELECT
  c.id,
  2 * c.region_id - 1 + (n % 2),
  c.region_id,
  (ARRAY['Device offline','Billing question','Install follow-up','Intermittent fault','Access request'])[(n % 5) + 1],
  (ARRAY['open','pending','closed'])[(n % 3) + 1],
  (ARRAY['low','medium','high'])[(n % 3) + 1],
  now() - ((n % 14) || ' days')::interval - ((n % 24) || ' hours')::interval
FROM generate_series(1, 250) n
JOIN customers c ON c.id = ((n - 1) % 50) + 1;

ANALYZE;
