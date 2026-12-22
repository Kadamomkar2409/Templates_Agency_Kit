# PRD traceability

This audit covers the repository through project step 4a. Build numbers below refer to the seven stages in the local PRD. The target is a Private Connectors template for operations, finance, account and support staff at firms of roughly 20–500 people using team AI clients. The PRD budgets about 1.5 engineer-weeks for the engine and assumes no upstream product dependency.

A **done** configuration row means the startup loader validates the contract. Runtime enforcement has its own rows. For exclusions, **done** describes the current connector surface as inspected at this revision. **Manual** identifies a check or record that requires a person. “not yet” in the evidence column means there is no automated proof of the full requirement. Where a test covers only part of a requirement, the notes identify that boundary.

**Status counts (62 requirements)** done (37), not started (6), in progress (13), manual, partial: local only (1), manual (2), out of scope (owner decision) (3).

The [release audit](AUDIT.md) records the clean rerun, injection corpus counts, dependency findings and open manual gates.

The client-verification note for acceptance test 5 is owner-supplied. No manual session evidence was added in this documentation change.

## Supported databases and client setup

| Requirement | Where implemented | Test evidence | Status | Notes |
| --- | --- | --- | --- | --- |
| Read PostgreSQL through its driver adapter | `src/adapters/postgres/adapter.ts` | `tests/integration/postgres-adapter.test.ts` - `uses the replica endpoint and binds scalar plan values` | done | Runs on PostgreSQL 16 with a real pool. |
| Read MySQL through its driver adapter | not yet | not yet | not started | Only the driver identifier is accepted in connection configuration. |
| Read SQL Server through its driver adapter | not yet | not yet | not started | Only the driver identifier is accepted in connection configuration. |
| Read MongoDB through its driver adapter | not yet | not yet | not started | Only the driver identifier is accepted in connection configuration. |
| Generate an editable entity draft from live metadata | `src/cli/introspect.ts`, `src/cli/entity-draft.ts` | `tests/integration/postgres-adapter.test.ts` - `CLI protects existing files and the generated seed draft passes full config validation` | done | Exclusive output by default. Review warnings before applying a draft. |

## Scope included

| Requirement | Where implemented | Test evidence | Status | Notes |
| --- | --- | --- | --- | --- |
| Discover the source schema | `src/adapters/postgres/catalog.ts` | `tests/integration/postgres-adapter.test.ts` - `live draft covers seed types, primary keys, foreign keys, indexes and sensitive fields` | in progress | PostgreSQL discovery is verified. Three other database implementations remain. |
| Present engineer-selected business entities over tables or collections | `src/query/records.ts` | `tests/integration/record-queries.test.ts` - `search and lookup enforce hand-built scope, projection and masking in executed SQL` | in progress | Reads project configured, permitted fields. Local MCP discovery is available. Collection adapters remain. |
| Execute search with bound values | `src/query/records.ts` | `tests/integration/record-queries.test.ts` - `600 invoices in exact order at page size 7 desc` | done | Internal PostgreSQL search is verified. The MCP tool contract has its own row. |
| Execute single-record lookup with bound values | `src/query/records.ts` | `tests/integration/record-queries.test.ts` - `search and lookup enforce hand-built scope, projection and masking in executed SQL` | done | Primary-key lookup binds its ID and scope. Related records are tracked under the tool contract. |
| Execute grouped aggregation with bound values | `src/query/records.ts` | `tests/integration/aggregate-related.test.ts` - `aggregate combines region scope with filters and bounds ordered groups` | done | Grouping and metric fields are allowlisted. Filter values are bound. |
| Bound the number of returned rows | `src/query/records.ts` | `tests/integration/record-queries.test.ts` - `lookahead distinguishes one fewer, exactly the limit and one extra` | in progress | Search and aggregate use configured ceilings. Each related collection has a ten-row cap. Reports enforce max_rows with lookahead (reports.test.ts). |
| Bound execution time | `src/adapters/postgres/adapter.ts`, `src/config/validate.ts` | `tests/integration/postgres-adapter.test.ts` - `configured timeout cancels pg_sleep across concurrent pooled sessions` | in progress | Verified per PostgreSQL session. Other driver implementations remain. |
| Restrict entity visibility by role | `src/access/context.ts`, `src/query/records.ts` | `tests/integration/record-queries.test.ts` - `search and lookup enforce hand-built scope, projection and masking in executed SQL` | in progress | Search, aggregate, lookup and related reads enforce the supplied context. Local discovery resolves roles. All six tools resolve the verified HTTP email or local stdio identity. |
| Restrict row visibility by role | `src/access/context.ts`, `src/query/records.ts` | `tests/integration/record-queries.test.ts` - `search and lookup enforce hand-built scope, projection and masking in executed SQL` | in progress | Search, aggregate, lookup and related reads enforce the supplied context. Local discovery resolves roles. All six tools resolve the verified HTTP email or local stdio identity. |
| Restrict field visibility by role | `src/access/context.ts`, `src/query/records.ts` | `tests/integration/record-queries.test.ts` - `search and lookup enforce hand-built scope, projection and masking in executed SQL` | in progress | Search, aggregate, lookup and related reads enforce the supplied context. Local discovery resolves roles. All six tools resolve the verified HTTP email or local stdio identity. |
| Offer approved queries by report ID | `src/modules/connector/` | `tests/integration/discovery-stdio.test.ts` | done | Verified through the compiled stdio server against PostgreSQL. |
| Record connector queries | `src/modules/connector/tool-call.ts` | `tests/integration/discovery-stdio.test.ts` | done | Verified JSON-lines events for successes, denials, invalid requests and rate limiting. |

## Scope excluded

| Requirement | Where implemented | Test evidence | Status | Notes |
| --- | --- | --- | --- | --- |
| Keep model-supplied SQL off the connector interface | `src/app.module.ts`, `config/reports.json` | not yet | done | The discovery controllers accept no SQL. The three shipped SQL strings are engineer-authored SELECTs. |
| Exclude changes to business data | `src/adapters/postgres/permissions.ts`, `db/init/03-readonly-role.sh` | `tests/integration/postgres-adapter.test.ts` - `refuses inherited one-column UPDATE grant` | done | Also checks table grants and rejects a writable session. The bootstrap suite continues to exercise INSERT and DELETE refusal. |
| Exclude database-definition operations | `src/adapters/postgres/permissions.ts`, `src/app.module.ts` | `tests/integration/postgres-adapter.test.ts` - `refuses schema CREATE privilege` | done | The adapter also checks table and schema ownership. No public DDL tool exists. |
| Exclude warehouse and BI product features | `src/app.module.ts` | not yet | done | The planned grouped metrics and optional chart serve individual tool results. |
| Exclude vector retrieval | `src/app.module.ts` | not yet | done | No embedding, index or similarity-search interface is exposed. |

## Tool contracts

| Requirement | Where implemented | Test evidence | Status | Notes |
| --- | --- | --- | --- | --- |
| `list_entities()` → visible entities and their permitted fields | `src/modules/connector/discovery.tools.ts` | `tests/integration/discovery-stdio.test.ts` - `compiled stdio discovery tools enforce the support identity` | done | Lists role-visible entities and typed fields. |
| `describe_entity(entity)` → fields, field types, permitted filters and relations | `src/modules/connector/discovery.ts` | `tests/unit/discovery.test.ts` - `discovery applies entity and field policy for support` | done | Lists visible fields, permitted filter and sort fields, and accessible joins. |
| `search_records(entity, filters, sort, limit, cursor)` → rows, next cursor and `truncated` | `src/modules/connector/` | `tests/integration/discovery-stdio.test.ts` | done | Verified through the compiled stdio server against PostgreSQL. |
| `get_record(entity, id)` → a single record and related records the caller may read | `src/modules/connector/` | `tests/integration/discovery-stdio.test.ts` | done | Verified through the compiled stdio server against PostgreSQL. |
| `aggregate(entity, group_by, metric, filters)` → grouped count, sum or average | `src/modules/connector/` | `tests/integration/discovery-stdio.test.ts` | done | Verified through the compiled stdio server against PostgreSQL. |
| `run_report(report_id, params)` → the configured query's result with supplied arguments bound | `src/modules/connector/` | `tests/integration/discovery-stdio.test.ts` | done | Verified through the compiled stdio server against PostgreSQL. |

## Client configuration

| Requirement | Where implemented | Test evidence | Status | Notes |
| --- | --- | --- | --- | --- |
| `connection.json` specifies the driver, endpoint host, database, environment secret reference, replica and statement deadline | `config/connection.json`, `src/config/endpoint.ts`, `src/config/loader.ts` | `tests/integration/postgres-adapter.test.ts` - `custom port is honored and an unavailable endpoint fails safely` | done | The six keys remain. Account, port and TLS settings are resolved from the environment URI. The config suite verifies safe serialization. |
| `entities.json` maps the source object and declares visible fields, masks and joins | `config/entities.json`, `src/config/schemas.ts`, `src/config/validate.ts` | `tests/unit/config.test.ts` — `loads all five repository documents using the default directory`; `tests/unit/config.test.ts` — `rejects invalid config: join-remote` | done | Both ends of each join are validated. Source identifiers, keys and field capabilities support lookup and filtering. |
| `roles.json` defines accessible entities, row predicates and hidden fields by role | `config/roles.json`, `src/config/validate.ts` | `tests/unit/config.test.ts` — `rejects invalid config: row-field`; `tests/unit/config.test.ts` — `rejects invalid config: hidden-field` | done | The users map associates email with role and scalar attributes. |
| `reports.json` stores named statements and their typed arguments | `config/reports.json`, `src/config/schemas.ts`, `src/config/validate.ts` | `tests/unit/config.test.ts` — `rejects invalid config: report-placeholder`; `tests/unit/config.test.ts` — `rejects invalid config: unused-param` | done | Startup also checks report roles, entities and reserved bindings. |
| `limits.json` sets the row ceiling, statement deadline and per-user request budget | `config/limits.json`, `src/config/schemas.ts`, `src/config/validate.ts` | `tests/unit/config.test.ts` — `rejects invalid config: max-too-high`; `tests/unit/config.test.ts` — `rejects invalid config: timeout-mismatch` | done | Rate limits include a request count and time window. Additional operational settings are recorded in DECISIONS.md. |

## Access and approvals

| Requirement | Where implemented | Test evidence | Status | Notes |
| --- | --- | --- | --- | --- |
| Authenticate through the client’s OAuth 2.0 identity provider and resolve role by email | `src/auth/http.ts`, `src/access/resolver.ts` | `tests/integration/oauth.test.ts` | done | Local Keycloak signs real tokens. HTTP role views match stdio for all five fixture users. |
| Use one shared read-only database identity and select the replica when available | `src/config/endpoint.ts`, `src/adapters/postgres/` | `tests/integration/postgres-adapter.test.ts` - `uses the replica endpoint and binds scalar plan values` | in progress | PostgreSQL verifies grants and routes to the configured replica hostname. Other adapter contracts remain. |
| Apply row restrictions and field masking while building queries | `src/access/resolver.ts`, `src/query/` | `tests/acceptance/access-control.test.ts` | done | 49 table-driven cases through compiled stdio tools with real PostgreSQL, audit events and SQL predicate checks. |
| Bind all query values and keep filter data separate from the statement | `src/query/records.ts`, `src/adapters/postgres/adapter.ts` | `tests/integration/record-queries.test.ts` - `hostile values retain identical SQL and hostile identifiers never reach PostgreSQL` | in progress | Observed search, aggregate and lookup statements retain their shape as bound values change. Named reports have separate binding tests. |
| Provide read access without an approval workflow | `src/app.module.ts` | not yet | done | The current module registers no approval flow. Review the published tools when handlers exist. |

## User interface

| Requirement | Where implemented | Test evidence | Status | Notes |
| --- | --- | --- | --- | --- |
| Render results in a sortable table with page navigation | `src/widgets/app/` | `tests/integration/widgets.test.ts` | done | result-table via compiled MCP tool results. |
| Display a record in a card | `src/widgets/app/` | `tests/integration/widgets.test.ts` | done | record-card via compiled MCP tool results. |
| Optionally plot aggregate results with bars | not yet | not yet | not started | Optional component. |

## PRD build stages

| Requirement | Where implemented | Test evidence | Status | Notes |
| --- | --- | --- | --- | --- |
| 1. Implement driver adapters and metadata discovery | `src/adapters/`, `src/query/plan.ts`, `src/cli/` | `tests/integration/postgres-adapter.test.ts` - `live draft covers seed types, primary keys, foreign keys, indexes and sensitive fields` | in progress | The interface, PostgreSQL implementation and draft command are complete. MySQL, SQL Server and MongoDB remain. |
| 2. Build queries and register the six read tools | `src/modules/connector/` | `tests/integration/discovery-stdio.test.ts` | done | Verified through the compiled stdio server against PostgreSQL. |
| 3. Enforce row restrictions and field masking | `src/access/resolver.ts`, `src/query/` | `tests/acceptance/access-control.test.ts` | done | 49 table-driven cases through compiled stdio tools with real PostgreSQL, audit events and SQL predicate checks. |
| 4. Connect OAuth sign-in to role resolution | `src/auth/http.ts`, `src/access/resolver.ts` | `tests/integration/oauth.test.ts` | done | Local Keycloak signs real tokens. HTTP role views match stdio for all five fixture users. |
| 5. Build MCP Apps table and detail views | `src/widgets/app/` | `tests/integration/widgets.test.ts` | done | result-table and record-card via compiled MCP tool results. |
| 6. Exercise the seeded service in Studio and CI | `db/init/`, `tests/unit/`, `tests/integration/` | `tests/integration/postgres-bootstrap.test.ts` — `connector can read jobs and has no INSERT or DELETE grant` | in progress | Use real Postgres and run the repeatable checks locally. Studio cases remain pending. |
| 7. Deliver client setup and operational documentation | `README.md`, `docs/RUNBOOK.md`, `docs/CLIENT_ONBOARDING.md` | Five-file reference, local launch commands, credential rotation, manual metrics and residency form | done | Documentation delivered. Independent timing and two-client acceptance remain pending. |

## Acceptance checks

| Requirement | Where implemented | Test evidence | Status | Notes |
| --- | --- | --- | --- | --- |
| Attempt prohibited entity, row and field reads in 20 adversarial requests | `src/access/resolver.ts`, `src/query/` | `tests/acceptance/access-control.test.ts` | done | 49 table-driven cases through compiled stdio tools with real PostgreSQL, audit events and SQL predicate checks. |
| Prove hostile filter values leave the executed query structure intact | `src/query/records.ts` | `tests/integration/aggregate-related.test.ts` - `hostile inputs across three read paths preserve SQL shape or fail before execution` | done | The PostgreSQL observer covers search, aggregate and lookup. Report tests compare observed SQL across bound values. Compiled-tool tests verify role-scoped invocation. |
| Verify an over-limit result produces a continuation cursor and a true truncation flag | `src/query/records.ts`, `src/query/cursor.ts` | `tests/integration/record-queries.test.ts` - `lookahead distinguishes one fewer, exactly the limit and one extra` | done | Search checks the exact boundary and signs a cursor using the last returned row. |
| Measure p95 below three seconds on an indexed table of one million rows | `tests/perf/benchmark.ts` | `docs/PERF_RESULTS.md` | done | 1,000,600 invoices, 660 calls. Original p95 412.35 ms; release rerun 704.56 ms (docs/AUDIT.md). |
| Verify a custom connector session in each of Claude and ChatGPT | Local client checks | `docs/MANUAL_TESTS.md` | manual, partial: local only | Pending human sign-off. Earlier owner-reported local Claude and Studio use; two-identity checklist supplied. ChatGPT needs public HTTPS. |
| Time an independent engineer configuring client two in under four hours | Timed second-client setup | `docs/CLIENT_WALKTHROUGH.md` | manual | Pending independent human run. Record wall-clock time, problems and assistance. |

## Pilot measurements

| Requirement | Where implemented | Test evidence | Status | Notes |
| --- | --- | --- | --- | --- |
| Measure weekly adoption as distinct active users divided by licensed seats | not yet | not yet | not started | Planned metrics command in PLAN.md. Combine weekly log identities with the client seat count. |
| Measure query volume per active user | not yet | not yet | not started | The planned metrics command divides weekly successful queries by weekly distinct active users. |
| Record engineer time spent deploying a client | not yet | not yet | out of scope (owner decision) | A local development deliverable has no deployment hours to measure. |
| Track operational incidents during the pilot | `docs/RUNBOOK.md` | Manual weekly review | manual | Group audit failures by category for triage. An operator records confirmed incidents. |

## Risks and follow-up

| Requirement | Where implemented | Test evidence | Status | Notes |
| --- | --- | --- | --- | --- |
| Confirm a viable private route from NitroCloud to the client database | not yet | not yet | out of scope (owner decision) | Fixed outbound IP and tunnel feasibility are deferred until hosting is reconsidered. |
| Identify slow filters on large data sets | `src/adapters/postgres/catalog.ts`, `src/cli/entity-draft.ts` | `tests/integration/postgres-adapter.test.ts` - `warns about a large analyzed table with no key or filter index` | in progress | Verified against an analyzed 501,000-row fixture. PostgreSQL latency evidence is in PERF_RESULTS.md. Other driver warnings remain. |
| Handle demand for ad hoc SQL through an engineer-reviewed report catalog | `config/reports.json`, `src/config/validate.ts` | `tests/unit/config.test.ts` — `rejects invalid config: report-placeholder` | in progress | Catalog support exists. The report tool is registered. Operational intake remains. |
| Obtain client agreement on where host models process returned data | `docs/CLIENT_ONBOARDING.md` | Written acceptance form | out of scope (owner decision) | Form supplied; collecting signatures for a hosted rollout remains outside the local build. |
