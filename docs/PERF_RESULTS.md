# Acceptance 4: PostgreSQL response latency

**Passed on 2026-12-20.** Across 660 successful requests, p95 was **412.35 ms** against the 3,000 ms limit. The 324 invoice data requests alone had a p95 of **559.16 ms**.

## Environment and reproduction

Windows 11 Home Single Language 10.0.26300, AMD Ryzen 5 5600H (6 cores, 12 logical processors), 7.35 GiB RAM visible to Windows. Docker Desktop reported 12 CPUs and 3.50 GiB of memory. PostgreSQL 16.16 and Node.js 24.17.0. The local Keycloak container was running during the measurement.

From the repository root with dependencies installed and the fixture credentials in the local `.env`:

```powershell
docker compose up -d --wait postgres
npm run db:perf
npm run test:perf
npm run acceptance:summary
```

Setup connects to the maintenance database to create `fieldops_perf`, then applies all fixture writes and grants inside that database. Repeating setup validates the invoice count and refreshes planner statistics. The benchmark verifies the database name, `connector_ro` login, and every table count before timing requests.

| Database | Regions | Customers | Technicians | Jobs | Invoices | Tickets |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| fieldops_perf | 4 | 50 | 8 | 300 | 1,000,600 | 250 |

## Workload and results

Ten concurrent callers ran sequential requests within each lane: three admin, three finance, two ops.east and two ops.west. Each cycle used all six tools. Authorized invoice searches used status and amount range, customer ID, region ID and issue date, with page limits and signed cursor continuation. Full-table aggregates summed amounts by status and averaged amounts by region. The named unpaid-invoice report requested amounts over 5,000 plus the cycle number. Ops callers exercised scoped jobs and the overdue-jobs report.

The 550 direct calls use the registered tool functions, resolver, audit log and real database pool. The next 110 calls use four compiled stdio servers, one per identity, with ten concurrent client lanes. The temporary benchmark config allows 1,000 requests per user per minute so this measures completed reads. Timing covers dispatch through the returned result, including transport and decoding for stdio. Startup, compilation and diagnostic plans are outside the timing window. This was a warm local run. Percentiles use nearest rank, and combined percentiles use individual samples.

| Phase | Tool or subset | Requests | p50 ms | p95 ms | p99 ms |
| --- | --- | ---: | ---: | ---: | ---: |
| direct | search_records | 250 | 9.78 | 530.92 | 1111.33 |
| direct | aggregate | 100 | 129.25 | 455.70 | 574.27 |
| direct | run_report | 50 | 9.66 | 38.28 | 49.64 |
| direct | get_record | 50 | 11.40 | 44.93 | 55.04 |
| direct | describe_entity | 50 | 0.45 | 1.59 | 1.90 |
| direct | list_entities | 50 | 0.39 | 0.86 | 5.95 |
| direct | overall | 550 | 8.35 | 417.56 | 745.44 |
| direct | invoice data | 270 | 9.75 | 559.16 | 1111.33 |
| stdio | search_records | 50 | 9.62 | 647.34 | 922.97 |
| stdio | aggregate | 20 | 96.53 | 208.33 | 239.37 |
| stdio | run_report | 10 | 7.80 | 12.20 | 12.20 |
| stdio | get_record | 10 | 6.97 | 27.89 | 27.89 |
| stdio | describe_entity | 10 | 1.89 | 3.90 | 3.90 |
| stdio | list_entities | 10 | 1.81 | 5.01 | 5.01 |
| stdio | overall | 110 | 7.90 | 376.61 | 908.45 |
| stdio | invoice data | 54 | 11.00 | 647.34 | 922.97 |
| combined | search_records | 300 | 9.75 | 530.92 | 1110.65 |
| combined | aggregate | 120 | 111.10 | 412.35 | 574.27 |
| combined | run_report | 60 | 9.28 | 38.00 | 49.64 |
| combined | get_record | 60 | 10.85 | 38.31 | 55.04 |
| combined | describe_entity | 60 | 0.49 | 2.23 | 3.90 |
| combined | list_entities | 60 | 0.41 | 2.72 | 5.95 |
| combined | overall | 660 | 8.05 | 412.35 | 905.17 |
| combined | invoice data | 324 | 10.37 | 559.16 | 1110.65 |

## EXPLAIN ANALYZE findings

After timing, the benchmark replayed representative observed statements and bindings with `EXPLAIN (ANALYZE, BUFFERS)` under the read-only login. These single-request execution times exclude queuing and transport.

| Operation | Observed plan | Execution ms |
| --- | --- | ---: |
| Status and amount range, first page | Index scan on `idx_invoices_status` with incremental sort on amount and ID | 0.314 |
| Cursor continuation | Same index and sort; scanned seven rows for the next five plus lookahead | 0.154 |
| Issue-date search | The broad date range and `DESC NULLS LAST` order used a parallel sequential scan and top-N sort | 165.171 |
| Sum by status | Parallel sequential scan with partial hash aggregation and final grouping | 89.785 |
| Average by region | Parallel sequential scan with partial hash aggregation and final grouping | 94.900 |
| Unpaid-invoice report | `idx_invoices_issued_id` supplies descending date and ascending ID; customer primary-key lookups join 101 qualifying invoices including lookahead | 0.337 |
