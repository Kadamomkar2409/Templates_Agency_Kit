# PRD traceability

This audit covers the repository through project step 1b. Build numbers below refer to the seven stages in the local PRD. The target is a Private Connectors template for operations, finance, account and support staff at firms of roughly 20–500 people using team AI clients. The PRD budgets about 1.5 engineer-weeks for the engine and assumes no upstream product dependency.

A **done** configuration row means the startup loader validates the contract. Runtime enforcement has its own rows. For exclusions, **done** describes the current connector surface as inspected at this revision. **Manual** identifies a check or record that requires a person. “not yet” in the evidence column means there is no automated proof of the full requirement. Where a test covers only part of a requirement, the notes identify that boundary.

## Supported databases and client setup

| Requirement | Where implemented | Test evidence | Status | Notes |
| --- | --- | --- | --- | --- |
| Read PostgreSQL through its driver adapter | `db/init/`, `docker-compose.yml` | `tests/integration/postgres-bootstrap.test.ts` — `connector session has the expected identity and database limits` | in progress | A live fixture and restricted login exist. The application adapter is pending. |
| Read MySQL through its driver adapter | not yet | not yet | not started | Only the driver identifier is accepted in connection configuration. |
| Read SQL Server through its driver adapter | not yet | not yet | not started | Only the driver identifier is accepted in connection configuration. |
| Read MongoDB through its driver adapter | not yet | not yet | not started | Only the driver identifier is accepted in connection configuration. |
| Generate an editable entity draft from live metadata | not yet | not yet | not started | An engineer must review and trim the draft before exposing it. |

## Scope included

| Requirement | Where implemented | Test evidence | Status | Notes |
| --- | --- | --- | --- | --- |
| Discover the source schema | not yet | not yet | not started | The introspection CLI is pending. |
| Present engineer-selected business entities over tables or collections | `config/entities.json`, `src/config/schemas.ts` | `tests/unit/config.test.ts` — `loads all five repository documents using the default directory` | in progress | FieldOps maps five tables. Runtime discovery and collection support remain. |
| Execute search with bound values | not yet | not yet | not started | Requires the query builder and adapter execution path. |
| Execute single-record lookup with bound values | not yet | not yet | not started | Requires the query builder and adapter execution path. |
| Execute grouped aggregation with bound values | not yet | not yet | not started | Requires the query builder and adapter execution path. |
| Bound the number of returned rows | `config/limits.json`, `src/config/schemas.ts` | `tests/unit/config.test.ts` — `rejects invalid config: max-too-high` | in progress | Configuration caps pages at 100. Runtime limits and lookahead are pending. |
| Bound execution time | `config/limits.json`, `db/init/03-readonly-role.sh`, `src/config/validate.ts` | `tests/integration/postgres-bootstrap.test.ts` — `connector session has the expected identity and database limits` | in progress | The Postgres fixture has a five-second timeout. Adapters must apply the client setting. |
| Restrict entity visibility by role | `config/roles.json`, `src/config/validate.ts` | `tests/unit/config.test.ts` — `rejects invalid config: role-entity` | in progress | Policy references are checked at startup. Query-time enforcement is pending. |
| Restrict row visibility by role | `config/roles.json`, `src/config/validate.ts` | `tests/unit/config.test.ts` — `rejects invalid config: row-field` | in progress | Policy references are checked at startup. Query-time enforcement is pending. |
| Restrict field visibility by role | `config/roles.json`, `src/config/validate.ts` | `tests/unit/config.test.ts` — `rejects invalid config: hidden-field` | in progress | Policy references are checked at startup. Query-time enforcement is pending. |
| Offer approved queries by report ID | `config/reports.json`, `src/config/validate.ts` | `tests/unit/config.test.ts` — `rejects invalid config: report-placeholder` | in progress | Three read queries are configured. Execution and result policy checks remain. |
| Record connector queries | `config/limits.json` | not yet | in progress | Only logging settings exist. Planned event fields and measurement rules are in PLAN.md. |

## Scope excluded

| Requirement | Where implemented | Test evidence | Status | Notes |
| --- | --- | --- | --- | --- |
| Keep model-supplied SQL off the connector interface | `src/app.module.ts`, `config/reports.json` | not yet | done | No tool controllers or evaluator are registered. The three shipped SQL strings are engineer-authored SELECTs. |
| Exclude changes to business data | `db/init/03-readonly-role.sh`, `src/app.module.ts` | `tests/integration/postgres-bootstrap.test.ts` — `PostgreSQL rejects INSERT in the connector session` | done | DELETE rejection is also tested. Admin seed utilities are separate from connector execution. |
| Exclude database-definition operations | `src/app.module.ts`, `db/init/03-readonly-role.sh` | not yet | done | There is no schema-management handler. Schema creation runs during fixture provisioning. |
| Exclude warehouse and BI product features | `src/app.module.ts` | not yet | done | The planned grouped metrics and optional chart serve individual tool results. |
| Exclude vector retrieval | `src/app.module.ts` | not yet | done | No embedding, index or similarity-search interface is exposed. |

## Tool contracts

| Requirement | Where implemented | Test evidence | Status | Notes |
| --- | --- | --- | --- | --- |
| `list_entities()` → visible entities and their permitted fields | not yet | not yet | not started | Takes no arguments. |
| `describe_entity(entity)` → fields, field types, permitted filters and relations | not yet | not yet | not started | The configuration calls the definitions `joins`. The caller sees relation metadata. |
| `search_records(entity, filters, sort, limit, cursor)` → rows, next cursor and `truncated` | not yet | not yet | not started | Maximum limit is 100. |
| `get_record(entity, id)` → a single record and related records the caller may read | not yet | not yet | not started | Apply policy to each related record. |
| `aggregate(entity, group_by, metric, filters)` → grouped count, sum or average | not yet | not yet | not started | Apply row and field restrictions before computing the metric. |
| `run_report(report_id, params)` → the configured query's result with supplied arguments bound | not yet | not yet | not started | The interface accepts a report ID and typed values. |

## Client configuration

| Requirement | Where implemented | Test evidence | Status | Notes |
| --- | --- | --- | --- | --- |
| `connection.json` specifies the driver, endpoint host, database, environment secret reference, replica and statement deadline | `config/connection.json`, `src/config/schemas.ts`, `src/config/loader.ts` | `tests/unit/config.test.ts` — `loads all five repository documents using the default directory` | done | The six JSON keys are asserted. The loaded configuration fixes the account to `connector_ro`. |
| `entities.json` maps the source object and declares visible fields, masks and joins | `config/entities.json`, `src/config/schemas.ts`, `src/config/validate.ts` | `tests/unit/config.test.ts` — `loads all five repository documents using the default directory`; `tests/unit/config.test.ts` — `rejects invalid config: join-remote` | done | Both ends of each join are validated. Source identifiers, keys and field capabilities support lookup and filtering. |
| `roles.json` defines accessible entities, row predicates and hidden fields by role | `config/roles.json`, `src/config/validate.ts` | `tests/unit/config.test.ts` — `rejects invalid config: row-field`; `tests/unit/config.test.ts` — `rejects invalid config: hidden-field` | done | The users map associates email with role and scalar attributes. |
| `reports.json` stores named statements and their typed arguments | `config/reports.json`, `src/config/schemas.ts`, `src/config/validate.ts` | `tests/unit/config.test.ts` — `rejects invalid config: report-placeholder`; `tests/unit/config.test.ts` — `rejects invalid config: unused-param` | done | Startup also checks report roles, entities and reserved bindings. |
| `limits.json` sets the row ceiling, statement deadline and per-user request budget | `config/limits.json`, `src/config/schemas.ts`, `src/config/validate.ts` | `tests/unit/config.test.ts` — `rejects invalid config: max-too-high`; `tests/unit/config.test.ts` — `rejects invalid config: timeout-mismatch` | done | Rate limits include a request count and time window. Additional operational settings are recorded in DECISIONS.md. |

## Access and approvals

| Requirement | Where implemented | Test evidence | Status | Notes |
| --- | --- | --- | --- | --- |
| Authenticate through the client’s OAuth 2.0 identity provider and resolve role by email | `config/roles.json`, `src/config/validate.ts` | `tests/unit/config.test.ts` — `rejects invalid config: user-role` | in progress | Only the static email-to-role mapping exists. The provider flow and verified identity mapping are pending. |
| Use one shared read-only database identity and select the replica when available | `src/config/loader.ts`, `db/init/03-readonly-role.sh` | `tests/integration/postgres-bootstrap.test.ts` — `connector session has the expected identity and database limits` | in progress | The fixture enforces the account defaults. Runtime routing and all four driver contracts remain. |
| Apply row restrictions and field masking while building queries | `config/roles.json`, `config/entities.json`, `src/config/validate.ts` | `tests/unit/config.test.ts` — `accepts custom scalar user attributes, literal row filters and both mask kinds` | in progress | This test proves configuration support. The query builder is pending. |
| Bind all query values and keep filter data separate from the statement | `src/query/sql-placeholders.ts` | `tests/unit/sql-placeholders.test.ts` — `returns each binding and its exact source span, including repeated names beside casts` | in progress | Tokenizer coverage only. No driver binding or injection acceptance test exists. |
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
| 1. Implement driver adapters and metadata discovery | not yet | not yet | not started | PostgreSQL fixture is available for the first adapter. |
| 2. Build queries and register the six read tools | `src/query/sql-placeholders.ts` | not yet | in progress | Placeholder scanning exists. Compilation, handlers, audit events and execution remain. |
| 3. Enforce row restrictions and field masking | not yet | not yet | not started | Configuration validation precedes enforcement. |
| 4. Connect OAuth sign-in to role resolution | `config/roles.json`, `src/config/validate.ts` | `tests/unit/config.test.ts` — `rejects invalid config: user-role` | in progress | Only static role references are verified. |
| 5. Build MCP Apps table and detail views | not yet | not yet | not started | Both UI routes remain to be implemented. |
| 6. Exercise the seeded service in Studio and CI | `db/init/`, `tests/unit/`, `tests/integration/` | `tests/integration/postgres-bootstrap.test.ts` — `connector can read jobs and has no INSERT or DELETE grant` | in progress | Local tests run against real Postgres. Studio cases and CI runs remain. |
| 7. Deliver client setup and operational documentation | `README.md`, `docs/PLAN.md` | not yet | in progress | Bootstrap guidance exists. Client runbook, planned metrics command and onboarding trial remain. |

## Acceptance checks

| Requirement | Where implemented | Test evidence | Status | Notes |
| --- | --- | --- | --- | --- |
| Attempt prohibited entity, row and field reads in 20 adversarial requests | not yet | not yet | not started | Run across role boundaries once tools and authentication exist. |
| Prove hostile filter values leave the executed query structure intact | not yet | not yet | not started | Requires evidence at the driver boundary. |
| Verify an over-limit result produces a continuation cursor and a true truncation flag | not yet | not yet | not started | A config ceiling alone cannot prove pagination. |
| Measure p95 below three seconds on an indexed table of one million rows | `db/perf/seed-perf.sql` | not yet | in progress | The seed adds one million invoices to the existing rows. Record actual cardinality, indexes and timings in the benchmark. |
| Verify a custom connector session in each of Claude and ChatGPT | not yet | not yet | manual | Record the two client runs in docs/MANUAL_TESTS.md when available. |
| Time an independent engineer configuring client two in under four hours | not yet | not yet | manual | Use only the JSON configuration and README. Record elapsed time and friction. |

## Pilot measurements

| Requirement | Where implemented | Test evidence | Status | Notes |
| --- | --- | --- | --- | --- |
| Measure weekly adoption as distinct active users divided by licensed seats | not yet | not yet | not started | Planned metrics command in PLAN.md. Combine weekly log identities with the client seat count. |
| Measure query volume per active user | not yet | not yet | not started | The planned metrics command divides weekly successful queries by weekly distinct active users. |
| Record engineer time spent deploying a client | not yet | not yet | manual | Capture engineer-hours in the rollout record. |
| Track operational incidents during the pilot | not yet | not yet | manual | The planned metrics output groups failed calls for triage. An operator records confirmed incidents. |

## Risks and follow-up

| Requirement | Where implemented | Test evidence | Status | Notes |
| --- | --- | --- | --- | --- |
| Confirm a viable private route from NitroCloud to the client database | not yet | not yet | manual | Ask the mentor to confirm fixed egress IP or tunnel support before a quote. |
| Identify slow filters on large data sets | not yet | not yet | not started | Introspection should flag missing index coverage. Enforce timeouts and benchmark representative filters. |
| Handle demand for ad hoc SQL through an engineer-reviewed report catalog | `config/reports.json`, `src/config/validate.ts` | `tests/unit/config.test.ts` — `rejects invalid config: report-placeholder` | in progress | Catalog support exists. The report tool and operational intake process remain. |
| Obtain client agreement on where host models process returned data | not yet | not yet | manual | Collect written acceptance in the deployment runbook before rollout. |
