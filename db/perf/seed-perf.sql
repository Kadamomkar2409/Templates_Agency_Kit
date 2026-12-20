\set ON_ERROR_STOP on
-- Acceptance test 4: p95 < 3s on an indexed 1-million-row table.
-- Invoked inside the isolated setup transaction by npm run db:perf.
DO $$ BEGIN
  IF current_database() <> 'fieldops_perf' THEN RAISE EXCEPTION 'Performance seed requires fieldops_perf'; END IF;
END $$;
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
