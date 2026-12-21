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
| Remove the extra connection keys `user`, `port` and `ssl`. Fix the effective user to `connector_ro` in the loader. | Retain a configurable login, port and TLS toggle. | The PRD names six settings. The fixed login preserves the read-only account contract. The fixture still uses its Compose port. Step 2 supersedes the fixed-account decision and resolves port and TLS through the secret URI. |
| Keep the email mapping at `roles.json.users[email].role` and the user's scalar attributes alongside it. | Duplicate identity assignments in a separate file. | The same document can validate every assignment against `roles`; row predicates can reference trusted attributes. OAuth must supply the verified email. |
| Retain `default_rows`, `max_filter_values` and `query_log` in limits.json as operational settings. | Create another client file. | They supply a default page size, bound filter lists and configure the in-scope audit log. The PRD's ceiling, timeout and per-user budget are all present. Filter-value logging defaults to false. |
| Keep primary keys, descriptions, types, enum values, filter/sort flags and excluded physical columns in entity mappings. Retain role unmask exceptions, nullable default role, report role/entity declarations, parameter constraints and optional report notes. | Strip these details from the sample. | These settings describe how to implement the specified reads, masking, validation and limits. The shipped role default is null. Step 2 records the deny-by-default decision below. |

### Execution gaps and decisions still needed

- Source inspection found no connector handlers for arbitrary SQL, writes, DDL, BI or vector retrieval. The admin-only bootstrap and performance seed operate on the fixture. All three shipped reports are SELECTs. The report schema accepts engineer-authored SQL text and checks its placeholders, **without validating statement semantics or deriving touched entities from SQL**. Decide how to verify read-only, policy-compatible report definitions before report execution ships. The database login alone cannot establish row and field authorization.
- The validator checks that a referenced user attribute occurs somewhere in the user map. A specific caller may still lack a required attribute. The access step must fail closed for that caller, including reports with optional engine-supplied region predicates.
- The PRD calls for four working adapters. At step 1b only the live PostgreSQL fixture existed. Step 2 adds its adapter. The tokenizer and sample queries currently use PostgreSQL syntax. Driver-specific binding and named-report support require validation for each remaining database.
- The schema seed's index comment overstates coverage (for example, `jobs.title` is filterable and unindexed). The performance script adds one million rows to a seeded table. Check actual cardinality and index coverage during the benchmark. The introspection and performance steps own those checks.
- The six tool names already matched. The prior instructions omitted several input names and mixed the search output flag into the input list. AGENTS.md and the trace now record all six signatures. No runtime tool schema or handler exists yet.
- The prior plan lacked the operator metrics command, seat-count denominator, incident review, mentor network confirmation and written residency acceptance. PLAN.md now assigns the log, measurement, runbook and risk work. Remaining implementation, acceptance and manual evidence gaps are itemized in [PRD traceability](PRD_TRACEABILITY.md).

## Step 2 decisions

| Decision | Alternative considered | Reason |
| --- | --- | --- |
| Resolve the secret reference to a complete connection URI. Keep credentials in a frozen, non-enumerable endpoint and discard the input string after parsing. | Fix a username in the loader or put port and TLS keys back in JSON. | A second client can bring its own account and endpoint using the same six config settings. Host and database are cross-checked. A configured replica replaces only the host. |
| Deny access to an email absent from the client’s user map. Keep `default_role` null unless a client explicitly sets one. | Grant a role implicitly to anyone authenticated by the provider. | Authentication establishes identity. A default role alone does not enroll an unlisted email. Enforcement belongs to the OAuth/access step. |
| Verify each physical PostgreSQL session before the pool lends it to a caller. | Check the default transaction setting or only the tables in entities.json. | Read-only defaults can coexist with write grants. Check the actual session, ACLs across public, column privileges, object ownership, CREATE privileges and reachable roles. Apply the configured timeout on session startup. [PostgreSQL privilege functions](https://www.postgresql.org/docs/16/functions-info.html) · [Pool initialization](https://node-postgres.com/apis/pool) |
| Discover readable tables in public and enable standalone filtering and sorting only on a leading, valid, unconditional B-tree key. | Treat included columns, partial indexes or trailing compound-key columns as universally usable. | A draft cannot assume a query predicate or other sort keys. Use the catalog row estimate and foreign keys plus ID, status, name and date-like fields to flag likely expensive filters. [PostgreSQL index catalog](https://www.postgresql.org/docs/16/catalog-pg-index.html) |
| Omit unrepresentable fields, keyless/composite-key entities and composite joins with review warnings. Carry existing aliases, masks and physical exclusions forward. | Invent a key or silently convert unknown types. | The five-file contract can express one primary-key field and one pair of join fields. The draft must validate before review. |
| Publish through a same-directory temporary file with exclusive creation by default and atomic replacement under `--force`. | Write directly to the destination. | A failed or concurrent run must preserve the previous complete file. |

## Step 3a decisions

| Decision | Alternative considered | Reason |
| --- | --- | --- |
| Require a resolved access context on both builders. The unrestricted factory is test-only. | Give the service a default privileged context. | Future identity resolution can supply effective permissions through the same interface. Trusted row predicates may reference a hidden field while the user projection, sort, filters and lookup cannot. Masked fields are projected with their effective masks and excluded from caller predicates and ordering. |
| Render SQL in the adapter from a neutral read operation and positional bindings. | Build SQL from request text. | Config lookups decide identifiers and capabilities before SQL generation. The adapter observer is opt-in and receives the final SQL and bound arguments only during plan execution. Production registration leaves it unset. |
| Use NULLS LAST in both directions and append the primary key in the final sort direction. Default to ascending primary key. Require an explicitly supplied primary key to be last. | Offset pages or PostgreSQL's direction-dependent default NULL ordering. | Lexicographic continuation can advance within equal and null groups. Preserve exact database sort keys as text internally so timestamps retain microseconds and decimals retain precision. Pages reflect the database at each read. |
| Authenticate the cursor with HMAC-SHA256 and a separate environment key. Bind caller, role, entity, effective predicates, order and projection, with a 24-hour expiry. | Accept a client-provided last ID or reuse the database password. | A continuation must belong to its originating query and caller. Treat the token as opaque in clients. It is signed, contains sort-key values and provides no encryption. Rotating the secret invalidates existing tokens. |
| Use a real, temporary PostgreSQL view for the NULL and microsecond invoice tests. | Alter rows in the shared seed. | All 600 seed invoices have populated job IDs. The view retains their IDs and lets the suite traverse equal values and actual NULLs at multiple page boundaries. |

## Local-only scope (owner decision)

The deliverable is a local development build using the NitroStack SDK (`@nitrostack/core`) and NitroStack Studio. The owner considered deploying to NitroCloud and using another host. Both alternatives would add public endpoint provisioning and deployment work outside this deliverable.

This decision overrides conflicting PRD requirements. Deployment-hour measurement, fixed outbound IP or tunnel evaluation, and residency sign-off for a hosted rollout are out of scope. The README retains hosting prerequisites for future reference.

Acceptance test 5 is **manual, partial: local only**. The owner specifies Claude Desktop and NitroStack Studio as the local verification surfaces. The ChatGPT portion remains unverified because this build has no public HTTPS endpoint.

## Step 3b decisions

| Decision | Alternative considered | Reason |
| --- | --- | --- |
| Return up to ten rows per allowed join, ordered by target primary key. Fetch eleven to determine truncation. | Unbounded expansion or nested pagination | A single lookup has predictable fan-out and reports incomplete collections. |
| Support min and max alongside the PRD's count, sum and average, per step 3b. Return PostgreSQL numeric sums and averages as decimal strings. | Limit the metric list or convert to JavaScript numbers | The step explicitly requires extrema and exact decimal results. |

## Step 4a decisions

| Decision | Alternative considered | Reason |
| --- | --- | --- |
| Resolve the exact configured email once per local stdio process. An absent or unknown email has an empty allowlist even with a default role. Refuse a production dev identity. | Use a fallback role or accept an email in tool arguments | Tool inputs cannot choose another identity. OAuth will supply verified identity in a later step. |
| Describe joins by alias and target entity. Advertise filtering and sorting only for visible, unmasked fields with those capabilities. | Return raw table and join definitions | Discovery reflects what the caller can query without disclosing internal columns. |

## Step 3c decisions

| Decision | Alternative considered | Reason |
| --- | --- | --- |
| Treat report SQL as engineer-reviewed code. Startup checks provide a safety net and cannot prove authorization. | Infer policy from a plan and output names alone | Engineers must review aliases, predicates, functions and joined rows for each allowed role. |
| Bind typed positional values and cap reports at `limits.max_rows` with one lookahead row in an outer query. | Depend on each report author to apply the ceiling | Reports have no caller limit. The outer cap also bounds reports without an inner LIMIT. |

## Step 4b decisions

| Decision | Alternative considered | Reason |
| --- | --- | --- |
| Register decorated modules directly with NitroStackServer and suppress its automatic spillover resource. Use the SDK's 2025-11-25 stdio protocol path. | Application factory and automatic protocol selection | The factory always registers health and widget examples. The automatic stdio path returned an initialization error with the tools-only catalog. Local stdio requires no HTTP health endpoint. |
| Count admitted calls in a per-user sliding window within each stdio process. Include denied and invalid calls in the budget. | Fixed intervals or shared external state | This matches the local process identity and avoids boundary bursts. |
| Write one JSON line before returning each outcome when query logging is enabled. Opt-in filter logging includes validated non-text values on success. | Log raw arguments | Free text, report params, cursors and protocol metadata can contain sensitive material. Lookup row counts include related rows. |

## Step 5 decisions

| Decision | Alternative considered | Reason |
| --- | --- | --- |
| Normalize ASCII email letters to lowercase on configuration load and caller lookup. Reject case-colliding user keys. | Step 4a exact-case lookup | Case variants identify one caller and share an audit identity. Entity names still require exact matches. |
| Resolve the fixed process identity inside the audited tool call. | Abort process startup for a missing user attribute | The request fails before SQL and leaves a denial event for that user. |

## Step 6 decisions

| Decision | Alternative considered | Reason |
| --- | --- | --- |
| Run NitroStack OAuthGuard on a fresh context at the HTTP boundary, using OAuthModule.forRoot with mandatory JWKS verification. Bind only the resulting email to the asynchronous request. | Guard individual tools or bind identity to a session | Every MCP method requires the HTTP bearer credential, including discovery calls. Concurrent callers have separate identities. |
| Serve the configured NitroStack tools through stateless MCP Streamable HTTP on loopback. Require exact time and issuer checks on the verified JWT and take email from that same signed payload. | Use the SDK introspection projection alone | The projection omits email and the JWT verifier permits clock tolerance. |
| Import an optional, disposable FieldOps realm. Separate the API audience from the confidential client's ID. | Use a shared hosted IdP or enable Keycloak for every local run | Real sign-in tests run locally, with password grants confined to fixture clients. |

## Step 10a decisions

| Decision | Alternative considered | Reason |
| --- | --- | --- |
| Seed and analyze `fieldops_perf` using the shared cluster login for provisioning and `connector_ro` for every measured read. | Add invoices to the main fixture | Existing integration tests rely on 600 invoices. |
| Add an invoice date/ID index for new databases and the performance fixture. | Rely on the status/amount index for the named report | The date/ID index supplied the exact newest-first report order. The broad issue-date search still chose a parallel scan and top-N sort. Both phases passed the unchanged 3,000 ms gate. |

## Step 7a decisions

| Decision | Alternative considered | Reason |
| --- | --- | --- |
| Search sends explicit user navigation through the NitroStack widget SDK or MCP Apps host bridge. Report pages use the returned rows. | Re-query the report on each click | Only search accepts sort and cursor inputs. The report banner identifies the configured ceiling. |
| Return display types, mask flags and permitted sorts with the original response. | Discover fields from another tool call | The widgets can render dates, numerics, empty results and protected values with the same policy as the original query. |

The CLI bundles both pages with esbuild. Studio development previews serve those same bundles on loopback. The browser test drives an installed Chromium through playwright-core. See [widget integration notes](WIDGETS_NOTES.md).
