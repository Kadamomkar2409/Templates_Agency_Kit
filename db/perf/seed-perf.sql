-- Acceptance test 4: p95 < 3s on an indexed 1-million-row table.
-- Run manually: docker exec -i dbc-postgres psql -U postgres -d fieldops < db/perf/seed-perf.sql
INSERT INTO invoices (customer_id, job_id, region_id, amount, status, issued_at, due_at)
SELECT
  c.id,
  ((n - 1) % 300) + 1,
  c.region_id,
  round((random() * 9900 + 100)::numeric, 2),
  (ARRAY['paid','unpaid','overdue'])[(n % 3) + 1],
  current_date - (n % 700),
  current_date - (n % 700) + 30
FROM generate_series(1, 1000000) n
JOIN customers c ON c.id = ((n - 1) % 50) + 1;
ANALYZE invoices;
