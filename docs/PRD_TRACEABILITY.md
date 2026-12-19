# PRD traceability

This audit covers the repository through project step 4a. Build numbers below refer to the seven stages in the local PRD. The target is a Private Connectors template for operations, finance, account and support staff at firms of roughly 20–500 people using team AI clients. The PRD budgets about 1.5 engineer-weeks for the engine and assumes no upstream product dependency.

A **done** configuration row means the startup loader validates the contract. Runtime enforcement has its own rows. For exclusions, **done** describes the current connector surface as inspected at this revision. **Manual** identifies a check or record that requires a person. “not yet” in the evidence column means there is no automated proof of the full requirement. Where a test covers only part of a requirement, the notes identify that boundary.

**Status counts (62 requirements)**  done (19), in progress (27), not started (10), manual (2), manual, partial: local only (1), out of scope (owner decision) (3).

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
| Restrict entity visibility by role | `src/access/context.ts`, `src/query/records.ts` | `tests/integration/record-queries.test.ts` - `search and lookup enforce hand-built scope, projection and masking in executed SQL` | in progress | Search, aggregate, lookup and related reads enforce the supplied context. Local discovery resolves roles. Other tool handlers and OAuth remain. |
| Restrict row visibility by role | `src/access/context.ts`, `src/query/records.ts` | `tests/integration/record-queries.test.ts` - `search and lookup enforce hand-built scope, projection and masking in executed SQL` | in progress | Search, aggregate, lookup and related reads enforce the supplied context. Local discovery resolves roles. Other tool handlers and OAuth remain. |
| Restrict field visibility by role | `src/access/context.ts`, `src/query/records.ts` | `tests/integration/record-queries.test.ts` - `search and lookup enforce hand-built scope, projection and masking in executed SQL` | in progress | Search, aggregate, lookup and related reads enforce the supplied context. Local discovery resolves roles. Other tool handlers and OAuth remain. |
| Offer approved queries by report ID | `config/reports.json`, `src/config/validate.ts` | `tests/unit/config.test.ts` — `rejects invalid config: report-placeholder` | in progress | Step 3c validates and executes reviewed SQL in src/query/reports.ts (tests/integration/reports.test.ts). MCP handler pending. |
| Record connector queries | `config/limits.json` | not yet | in progress | Only logging settings exist. Planned event fields and measurement rules are in PLAN.md. |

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
| `search_records(entity, filters, sort, limit, cursor)` → rows, next cursor and `truncated` | `src/query/records.ts` | `tests/integration/record-queries.test.ts` - `600 invoices in exact order at page size 7 desc` | in progress | Internal contract implemented with column metadata and row count. MCP publication remains. |
| `get_record(entity, id)` → a single record and related records the caller may read | `src/query/records.ts` | `tests/integration/aggregate-related.test.ts` - `related collections enforce independent target scope, projection and per-join cap` | in progress | Internal lookup includes allowed joins. MCP registration is pending. |
| `aggregate(entity, group_by, metric, filters)` → grouped count, sum or average | `src/query/records.ts` | `tests/integration/aggregate-related.test.ts` - `aggregate combines region scope with filters and bounds ordered groups` | in progress | Internal grouped metrics are implemented. MCP registration is pending. |
| `run_report(report_id, params)` → the configured query's result with supplied arguments bound | `src/query/reports.ts` | `tests/integration/reports.test.ts` | in progress | Internal execution verified. MCP handler pending. |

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
| Authenticate through the client’s OAuth 2.0 identity provider and resolve role by email | `config/roles.json`, `src/config/validate.ts` | `tests/unit/config.test.ts` — `rejects invalid config: user-role` | in progress | Unlisted email is denied by default. Local identity resolves through roles.json. The provider flow and verified identity mapping are pending. |
| Use one shared read-only database identity and select the replica when available | `src/config/endpoint.ts`, `src/adapters/postgres/` | `tests/integration/postgres-adapter.test.ts` - `uses the replica endpoint and binds scalar plan values` | in progress | PostgreSQL verifies grants and routes to the configured replica hostname. Other adapter contracts remain. |
| Apply row restrictions and field masking while building queries | `src/query/records.ts`, `src/adapters/postgres/read-sql.ts` | `tests/integration/record-queries.test.ts` - `search and lookup enforce hand-built scope, projection and masking in executed SQL` | in progress | PostgreSQL applies supplied permissions before aggregation and independently to each joined target. Local email resolution supplies the context. |
| Bind all query values and keep filter data separate from the statement | `src/query/records.ts`, `src/adapters/postgres/adapter.ts` | `tests/integration/record-queries.test.ts` - `hostile values retain identical SQL and hostile identifiers never reach PostgreSQL` | in progress | Observed search, aggregate and lookup statements retain their shape as bound values change. Additional tools remain. |
| Provide read access without an approval workflow | `src/app.module.ts` | not yet | done | The current module registers no approval flow. Review the published tools when handlers exist. |

## User interface

| Requirement | Where implemented | Test evidence | Status | Notes |
| --- | --- | --- | --- | --- |
| Render results in a sortable table with page navigation | not yet | not yet | not started | MCP Apps result view. |
| Display a record in a card | not yet | not yet | not started | MCP Apps detail view. |
| Optionally plot aggregate results with bars | not yet | not yet | not started | Optional component. |

## PRD build stages

| Requirement | Where implemented | Test evidence | Status | Notes |
| --- | --- | --- | --- | --- |
| 1. Implement driver adapters and metadata discovery | `src/adapters/`, `src/query/plan.ts`, `src/cli/` | `tests/integration/postgres-adapter.test.ts` - `live draft covers seed types, primary keys, foreign keys, indexes and sensitive fields` | in progress | The interface, PostgreSQL implementation and draft command are complete. MySQL, SQL Server and MongoDB remain. |
| 2. Build queries and register the six read tools | `src/query/records.ts` | `tests/integration/aggregate-related.test.ts` - `aggregate combines region scope with filters and bounds ordered groups` | in progress | Search, lookup, related reads and aggregate execute internally. Two discovery handlers are registered. Four handlers remain. |
| 3. Enforce row restrictions and field masking | `src/access/context.ts`, `src/query/records.ts` | `tests/integration/record-queries.test.ts` - `search and lookup enforce hand-built scope, projection and masking in executed SQL` | in progress | Enforcement accepts a resolved context. Local caller policy derives from roles.json. |
| 4. Connect OAuth sign-in to role resolution | `config/roles.json`, `src/config/validate.ts` | `tests/unit/config.test.ts` — `rejects invalid config: user-role` | in progress | Local email lookup is verified. OAuth sign-in remains pending. |
| 5. Build MCP Apps table and detail views | not yet | not yet | not started | Both UI routes remain to be implemented. |
| 6. Exercise the seeded service in Studio and CI | `db/init/`, `tests/unit/`, `tests/integration/` | `tests/integration/postgres-bootstrap.test.ts` — `connector can read jobs and has no INSERT or DELETE grant` | in progress | Use real Postgres and run the repeatable checks locally. Studio cases remain pending. |
| 7. Deliver client setup and operational documentation | `README.md`, `docs/PLAN.md` | not yet | in progress | Bootstrap, URI configuration and draft generation are documented. Client runbook, planned metrics command and onboarding trial remain. |

## Acceptance checks

| Requirement | Where implemented | Test evidence | Status | Notes |
| --- | --- | --- | --- | --- |
| Attempt prohibited entity, row and field reads in 20 adversarial requests | `src/query/records.ts` | `tests/integration/record-queries.test.ts` - `search and lookup enforce hand-built scope, projection and masking in executed SQL` | in progress | Hand-built restrictions tested. The 20 cross-role adversarial requests through the finished connector remain. |
| Prove hostile filter values leave the executed query structure intact | `src/query/records.ts` | `tests/integration/aggregate-related.test.ts` - `hostile inputs across three read paths preserve SQL shape or fail before execution` | in progress | The PostgreSQL observer covers search, aggregate and lookup. Report tests compare observed SQL across bound values. Tool-level verification remains pending. |
| Verify an over-limit result produces a continuation cursor and a true truncation flag | `src/query/records.ts`, `src/query/cursor.ts` | `tests/integration/record-queries.test.ts` - `lookahead distinguishes one fewer, exactly the limit and one extra` | done | Search checks the exact boundary and signs a cursor using the last returned row. |
| Measure p95 below three seconds on an indexed table of one million rows | `db/perf/seed-perf.sql` | not yet | in progress | The seed adds one million invoices to the existing rows. Record actual cardinality, indexes and timings in the benchmark. |
| Verify a custom connector session in each of Claude and ChatGPT | not yet | not yet | manual, partial: local only | verified locally in Claude Desktop and NitroStack Studio; ChatGPT needs a public HTTPS endpoint, not set up in this development-only build |
| Time an independent engineer configuring client two in under four hours | not yet | not yet | manual | Use only the JSON configuration and README. Record elapsed time and friction. |

## Pilot measurements

| Requirement | Where implemented | Test evidence | Status | Notes |
| --- | --- | --- | --- | --- |
| Measure weekly adoption as distinct active users divided by licensed seats | not yet | not yet | not started | Planned metrics command in PLAN.md. Combine weekly log identities with the client seat count. |
| Measure query volume per active user | not yet | not yet | not started | The planned metrics command divides weekly successful queries by weekly distinct active users. |
| Record engineer time spent deploying a client | not yet | not yet | out of scope (owner decision) | A local development deliverable has no deployment hours to measure. |
| Track operational incidents during the pilot | not yet | not yet | manual | The planned metrics output groups failed calls for triage. An operator records confirmed incidents. |

## Risks and follow-up

| Requirement | Where implemented | Test evidence | Status | Notes |
| --- | --- | --- | --- | --- |
| Confirm a viable private route from NitroCloud to the client database | not yet | not yet | out of scope (owner decision) | Fixed outbound IP and tunnel feasibility are deferred until hosting is reconsidered. |
| Identify slow filters on large data sets | `src/adapters/postgres/catalog.ts`, `src/cli/entity-draft.ts` | `tests/integration/postgres-adapter.test.ts` - `warns about a large analyzed table with no key or filter index` | in progress | Verified against an analyzed 501,000-row fixture. Other driver warnings and the latency benchmark remain. |
| Handle demand for ad hoc SQL through an engineer-reviewed report catalog | `config/reports.json`, `src/config/validate.ts` | `tests/unit/config.test.ts` — `rejects invalid config: report-placeholder` | in progress | Catalog support exists. The report tool and operational intake process remain. |
| Obtain client agreement on where host models process returned data | not yet | not yet | out of scope (owner decision) | Written residency acceptance for a hosted rollout is deferred. Local test data still requires appropriate handling. |
