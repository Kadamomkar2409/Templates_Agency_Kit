# Release candidate audit · 22 December 2026

The scope was the local PostgreSQL connector, its six tools, two widget bundles and loopback Keycloak fixture. The automated checks used real services. Manual client acceptance and independent onboarding remain open.

## Findings and fixes

| Finding | Change and verification |
| --- | --- |
| A configured user's null row-policy attribute was accepted as a matching value. For a regional user this could admit rows with no assigned region. | The resolver denies missing and null **user attributes** before constructing a query. Explicit literal policies retain their meaning. The compiled stdio acceptance case checks the denial, zero data statements and the audit entry. |
| A malformed local development identity flowed into the audit user field verbatim. | Validate the dev email before passing it to the resolver or logger. Invalid input takes the same empty-identity path as an absent email. Discovery unit coverage checks a non-email value and an unknown valid email. |
| Shared tool descriptions advertised filter operators on lookup, report and discovery calls. | Only search and aggregate advertise filter inputs. Describe still documents its returned filter metadata. Compiled MCP tool discovery checks the published descriptions. |
| The browser bridge test could silently skip on machines without Chromium. | Make a missing browser a test failure with a CHROME_BIN diagnostic. The README names the prerequisite. |
| The widget lockfile's root dependency range differed from its package manifest. | Aligned the declaration; the resolved version stays the same. The clean install exercises both lockfiles. |

## Hygiene and trust boundaries

- Scanned current project sources, tests, fixtures and operator docs. No shipped mock adapter, stub identity provider, hard-coded query result, unfinished TODO/FIXME, commented-out implementation or focused test was identified. Fixture SQL seeds, independent test expectations, startup EXPLAIN samples, bound SQL placeholders and blank manual sign-off forms are intentional. Direct dependencies have consumers in the server, type system, lint/build tooling, widget bundles or tests.
- Scanned 19 pre-release commits with Gitleaks in redacted mode and checked 293 historical blobs for private keys, credential URI/token patterns and overlap with current local secrets. No secret was detected. Credential URI candidates were confined to examples and test inputs. The Keycloak export references environment variables for the seven test users and confidential client. Neither .env nor PRD.md appeared in tracked history. Pattern scanning cannot establish the absence of every possible secret.
- Checked allowlisted identifiers, parameter binding, filter coercion, mask projection, scoped parent and child queries, report admission and the read-only session checks. Cursors are signed, expire and bind to caller, role and query shape. Their sort keys are readable. An engineer must approve report SQL and database-side functions for each permitted role; plan and output-name checks cannot prove correct scope.
- Reviewed local dev identity and the HTTP bearer-token guard, verified-email mapping and per-request identity context. HTTP requires a configured issuer, signing keys and audience. Row/role attributes come from local configuration. Per-process rate limits assume one server process per configured budget.
- Reviewed error mapping, query-log fields and widget data flow. Default audit lines omit filter values, payloads and credentials. Opt-in logs include eligible non-text filter values. In-process SQL observers have access to bindings and belong only in trusted instrumentation. Widget cells and labels use React text rendering. Paging and sorting can call only the search tool through the host bridge.
- Root npm audit reported **2 high, 7 moderate, 0 critical**. The high entries are Zod and its dependent NitroStack Core. Current Core 1.1.3 requires Zod 3; npm reports no compatible fix. A forced major override would change the SDK's schema contract. The moderate entries were @nitrostack/cli, archiver, archiver-utils, esbuild, glob, minimatch and zip-stream. The widget lockfile reported **0** advisories. Treat the root availability advisory as open until a compatible patched SDK is available. [Zod security advisory](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5)

## Clean verification

Recreated the Compose fixtures with `docker compose --profile auth down -v` and `docker compose --profile auth up -d --wait`. Rebuilt the separate performance database with `npm run db:perf`. A running checkout initially held an esbuild executable open and its widget dependencies needed reinstalling. Final verification used an isolated copy of the staged release files and both locked dependency trees from `npm ci`.

| Check | Final result |
| --- | --- |
| Lint, typecheck, build | 3 passed |
| Default npm test | 195 passed, 0 failed, 0 skipped |
| Separate real Keycloak test:auth | 8 passed |
| test:perf on 1,000,600 invoices | 550 direct and 110 stdio requests, 10 concurrent callers; combined p95 **704.56 ms** |
| acceptance:summary | 4 automated passes, 2 pending manual |

## Acceptance evidence

| PRD test | Status | Evidence |
| --- | --- | --- |
| 1 · Role, field and row boundaries | Automated | [49 table-driven cases](../tests/acceptance/access-control.test.ts), plus a separate all-six-tools East-region check. |
| 2 · Parameter binding | Automated | [Record queries](../tests/integration/record-queries.test.ts) have 32 hostile inputs, [aggregate and related reads](../tests/integration/aggregate-related.test.ts) have 54 (46 strings and 8 other JSON values), and [reports](../tests/integration/reports.test.ts) have 5. Total **91 corpus entries**, or **60 distinct inputs** after deduplicating between suites. Repeating an input across operators, tools or identifier positions does not add to that count. |
| 3 · Truncation and continuation | Automated | [Boundary, signature and paging checks](../tests/integration/record-queries.test.ts) and [compiled stdio calls](../tests/integration/discovery-stdio.test.ts). |
| 4 · Indexed million-row performance | Automated | [Benchmark](../tests/perf/benchmark.ts) and [fixture, percentiles and plans](PERF_RESULTS.md). |
| 5 · Claude and ChatGPT | Pending human sign-off | [Manual checklist](MANUAL_TESTS.md). Earlier local Claude use was reported; the latest Desktop connection has no confirmed successful session. ChatGPT requires public HTTPS and has not been tested. |
| 6 · Independent second client in under four hours | Pending human run | [Timed worksheet](CLIENT_WALKTHROUGH.md). The quickstart time is also an estimate. |

PostgreSQL is the sole verified adapter. External replica routing and external TLS handshakes remain unverified. MySQL, SQL Server and MongoDB adapters and the optional aggregate bar chart are unbuilt. NitroCloud and deployment are outside owner scope.
