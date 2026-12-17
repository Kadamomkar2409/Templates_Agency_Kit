# Step 0 decisions

| Decision | Alternatives considered | Reason |
| --- | --- | --- |
| Generate the official CLI 1.1.3 TypeScript starter in a temporary directory and integrate its bootstrap at the repository root. | Initialize over the existing files or copy a neighboring application. | The root already contained a database fixture, five config files and project instructions. Staging the generator preserved them and made the source of the scaffold reproducible. |
| Register only the root module and framework configuration during orientation. | Retain calculator tools, widgets, health examples and generated editor skills. | Those samples add unrelated behavior. The connector's six tools arrive in their assigned steps. |
| Use separate 32-byte random values for the admin and connector accounts. Use the connector value for both connector environment keys. | Keep example passwords or share a single account. | The fixture needs an admin for provisioning. The connector and verification session need only the read-only login. |
| Verify the real Compose database through a password-authenticated TCP session. Exercise zero-row writes and check grants independently. | Check the SQL initializer statically or test only with a local socket. | This verifies seed data, login, session settings and effective privileges while preserving data even if a grant regresses. |
| Keep a live account regression test in the Node test runner, plus ESLint and strict TypeScript checks. | Allow zero tests or add a separate test framework. | The initial fixture already has a meaningful contract and the standard runner supports it. |

## Step 1 decisions

| Decision | Alternatives considered | Reason |
| --- | --- | --- |
| Load the five documents eagerly into one frozen NitroStack value provider. | Read files lazily in handlers or expose mutable configuration. | A single invalid value prevents startup and all consumers see the same validated configuration. |
| Keep the environment reference and expose its resolved password as a non-enumerable, read-only connection property. Suppress parser excerpts in diagnostics. | Replace the reference inline or include the native JSON parse message. | Driver code can access the password explicitly while ordinary serialization and error messages omit its value. |
| Use strict schemas for fixed objects and typed maps for configurable names. User entries require a role and permit scalar attributes. Reserve JavaScript object prototype keys. | Hard-code region_id or allow arbitrary nested attributes. | A new client can declare its own row-policy attributes while map lookups stay unambiguous. |
| Treat hidden_columns as physical columns outside the exposed fields. Validate role-hidden and unmask references against exposed fields. | Require hidden_columns to appear in fields. | The shipped customer mapping deliberately omits tax_id from its exposed fields. |
| Return each SQL placeholder with its name and source span. Apply PostgreSQL quoting rules, skip casts and comments, and reserve the two engine parameter names. | Use a regex over the entire query or let a caller parameter shadow an engine binding. | Startup validation and later binding can use the same token boundaries and distinguish caller inputs from engine values. |
| Use tsx with the existing Node test runner and a separate strict no-emit test project. | Emit test JavaScript in the production build. | Tests and server code receive strict typechecking while the release artifact contains only the server. |

## Step 1b alignment audit

| Decision | Alternative considered | Reason |
| --- | --- | --- |
| Follow the untracked root PRD and maintain PRD_TRACEABILITY.md after each step. | Continue citing the PDF and treating the original examples as the contract. | The local PRD takes precedence. The trace separates startup validation from runtime behavior. |
| Use `joins` in entity JSON and retain the relation metadata in the planned `describe_entity` result. | Accept both config spellings. | The PRD uses different vocabulary for configuration and tool output. A single strict key keeps typos detectable. |
| Remove the extra connection keys `user`, `port` and `ssl`. Fix the effective user to `connector_ro` in the loader. | Retain a configurable login, port and TLS toggle. | The PRD names six settings. The fixed login preserves the read-only account contract. The fixture still uses its Compose port. Decide nonstandard endpoint and TLS provisioning with the adapter/deployment design before connecting client databases. |
| Keep the email mapping at `roles.json.users[email].role` and the user's scalar attributes alongside it. | Duplicate identity assignments in a separate file. | The same document can validate every assignment against `roles`; row predicates can reference trusted attributes. OAuth must supply the verified email. |
| Retain `default_rows`, `max_filter_values` and `query_log` in limits.json as operational settings. | Create another client file. | They supply a default page size, bound filter lists and configure the in-scope audit log. The PRD's ceiling, timeout and per-user budget are all present. Filter-value logging defaults to false. |
| Keep primary keys, descriptions, types, enum values, filter/sort flags and excluded physical columns in entity mappings. Retain role unmask exceptions, nullable default role, report role/entity declarations, parameter constraints and optional report notes. | Strip these details from the sample. | These settings describe how to implement the specified reads, masking, validation and limits. The shipped role default is null. Before OAuth rollout, settle whether a non-null fallback is permitted for unmapped email addresses. |

### Execution gaps and decisions still needed

- Source inspection found no connector handlers for arbitrary SQL, writes, DDL, BI or vector retrieval. The admin-only bootstrap and performance seed operate on the fixture. All three shipped reports are SELECTs. The report schema accepts engineer-authored SQL text and checks its placeholders, **without validating statement semantics or deriving touched entities from SQL**. Decide how to verify read-only, policy-compatible report definitions before report execution ships. The database login alone cannot establish row and field authorization.
- The validator checks that a referenced user attribute occurs somewhere in the user map. A specific caller may still lack a required attribute. The access step must fail closed for that caller, including reports with optional engine-supplied region predicates.
- The PRD calls for four working adapters. Only the live PostgreSQL fixture exists. The tokenizer and sample queries currently use PostgreSQL syntax. Driver-specific binding and named-report support require validation for each remaining database.
- The schema seed's index comment overstates coverage (for example, `jobs.title` is filterable and unindexed). The performance script adds one million rows to a seeded table. Check actual cardinality and index coverage during the benchmark. The introspection and performance steps own those checks.
- The six tool names already matched. The prior instructions omitted several input names and mixed the search output flag into the input list. AGENTS.md and the trace now record all six signatures. No runtime tool schema or handler exists yet.
- The prior plan lacked the operator metrics command, seat-count denominator, incident review, mentor network confirmation and written residency acceptance. PLAN.md now assigns the log, measurement, runbook and risk work. Remaining implementation, acceptance and manual evidence gaps are itemized in [PRD traceability](PRD_TRACEABILITY.md).
