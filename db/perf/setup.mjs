import { readFileSync } from 'node:fs';
import { URL } from 'node:url';
import process from 'node:process';
import { execFileSync } from 'node:child_process';

const sql = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const script = String.raw`
SELECT pg_advisory_lock(7146821);
SELECT 'CREATE DATABASE fieldops_perf TEMPLATE template0' WHERE NOT EXISTS
  (SELECT FROM pg_database WHERE datname='fieldops_perf') \gexec
\connect fieldops_perf
BEGIN;
SELECT pg_advisory_xact_lock(7146821);
SELECT to_regclass('public.invoices') IS NULL AS fresh \gset
\if :fresh
` + sql('../init/01-schema.sql') + sql('../init/02-seed.sql') + sql('./seed-perf.sql') + String.raw`
\endif
DO $$ BEGIN
  IF (SELECT count(*) FROM invoices) <> 1000600 THEN RAISE EXCEPTION 'Unexpected fieldops_perf invoice count'; END IF;
END $$;
GRANT CONNECT ON DATABASE fieldops_perf TO connector_ro;
GRANT USAGE ON SCHEMA public TO connector_ro;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO connector_ro;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO connector_ro;
` + sql('../init/04-invoice-date-index.sql') + '\nANALYZE;\nCOMMIT;\n';
execFileSync('docker', ['compose','exec','-T','postgres','psql','-X','-q','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres'],
  { input:script, stdio:['pipe','ignore','inherit'] });
process.stdout.write('fieldops_perf ready: 1,000,600 invoices\n');
