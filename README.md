# Database Connector · PostgreSQL template

Give operations, finance and support staff a way to ask questions about their database in an MCP client. A client engineer configures which tables, rows, fields and named reports each role may read. The connector uses one verified read-only database login. The FieldOps fixture lets an engineer try the whole path locally before configuring a second client.

```mermaid
flowchart LR
  S[Studio or Claude Desktop] -->|local stdio| D[Configured dev email]
  H[HTTP MCP client] -->|Bearer token| O[Verify JWT against issuer keys]
  D --> R[Email to role and attributes]
  O --> R
  C[Five client JSON files] --> R
  C --> Q
  R --> T[Six tools and per-user limit]
  T --> Q[Scoped query builder and reviewed reports]
  Q -->|bound values, read-only transaction| P[(PostgreSQL)]
  T --> L[Local JSON-lines audit log]
  T -->|role-scoped result| W[Host result table or record card]
```

## First query in Studio

Budget 15 minutes from clone with Git, Node.js **22.13+**, npm, Docker with Compose v2 and local NitroStack Studio installed. Start Docker Desktop on Windows or the Docker engine on Linux. Allow extra time for first-time installs and cold downloads. The 15-minute target has no independent timing yet.

1. In PowerShell or a Linux terminal, run these commands. Use a new checkout.

   ```sh
   git clone https://github.com/Kadamomkar2409/Templates_Agency_Kit.git
   cd Templates_Agency_Kit
   ```

2. On Windows run `Copy-Item .env.example .env`. On Linux run `cp .env.example .env && chmod 600 .env`. Open the new file in a private editor. Generate independent random values for the two database passwords, the cursor secret and the two Keycloak fixture secrets. Run the following once per value in a private terminal. Hex passwords need no URI escaping.

   ```sh
   node -p "require('node:crypto').randomBytes(32).toString('hex')"
   ```

   Replace the password in `DBC_DATABASE_URI` with the **same** value as `CONNECTOR_RO_PASSWORD`. Set `DBC_DEV_USER_EMAIL=admin@fieldops.example`. Keep the example's remaining settings for this fixture. Keep the file private and untracked.

3. From the project root run the following. The base profile starts PostgreSQL and initializes FieldOps on a fresh volume. Leave the dev watcher running.

   ```sh
   docker compose --env-file .env up -d --wait postgres
   npm install
   npm run dev
   ```

4. Open the displayed project directory in NitroStack Studio. Connect to the local stdio server with the project root as working directory (`node dist/index.js`). In **Tools → list_entities**, enter `{}` and execute. Admin should see customer, technician, job, invoice and ticket. For a first data row, run **get_record** with `{"entity":"ticket","id":1}`. [Studio guide](docs/STUDIO.md)

### Environment reference

| Variable in .env.example | Purpose and local example |
| --- | --- |
| POSTGRES_ADMIN_PASSWORD | Secret for local database provisioning and fixture tests. Keep it out of client connector environments. |
| CONNECTOR_RO_PASSWORD | Password assigned to the local connector_ro login during fixture initialization. |
| DBC_DATABASE_URI | Secret referenced by connection.json. Example shape: `postgresql://connector_ro:PASSWORD@localhost:5432/fieldops?sslmode=disable`. Percent-encode special characters in credentials. |
| DBC_CURSOR_SECRET | Separate random signing secret of at least 32 characters. Share across instances of one client. Rotation invalidates outstanding cursors. |
| DBC_DEV_USER_EMAIL | Local stdio process identity, e.g. `ops.east@fieldops.example`. Remove for HTTP or production. |
| DBC_QUERY_LOG | Local audit file, default `./logs/query.log`. Relative paths use the process working directory. |
| DBC_OAUTH_ISSUER | Exact trusted JWT issuer, locally `http://127.0.0.1:8180/realms/fieldops`. |
| DBC_OAUTH_AUDIENCE | Connector API audience, locally `dbc-connector`. |
| DBC_OAUTH_JWKS_URL | Trusted signing keys, locally `http://127.0.0.1:8180/realms/fieldops/protocol/openid-connect/certs`. |
| DBC_KC_TEST_PASSWORD | Password for local Keycloak fixture users. Set before realm import and auth tests. |
| DBC_KC_CLIENT_SECRET | Independent confidential-client secret for the local realm fixture. |

Other runtime settings include `DBC_CONFIG_DIR` (default `./config`), `MCP_TRANSPORT_TYPE` (use `stdio` or `http`), `PORT` (HTTP defaults to 8181) and `NODE_ENV` (local dev identity is blocked in production).

## Tool contract

Use discovery to find exact entity and field names for the current identity. The customer seen by support has a different field list and related collections from the one seen by admin.

| Tool | Inputs | Output |
| --- | --- | --- |
| list_entities | `{}` | Visible entities and their visible fields. |
| describe_entity | `entity`, e.g. `customer` | Fields and types, mask flags, allowed filters, allowed sorts and permitted joins. |
| search_records | `entity`; optional `filters`, `sort`, `limit`, `cursor` | Column metadata, rows, row count, permitted sorts, truncated flag and next_cursor. Replay the same query with its cursor to continue. Page cap 100. |
| get_record | `entity`, primary-key `id` | Record, metadata and permitted related collections. Each list has its own rows and truncated flag (ten related rows per list). |
| aggregate | `entity`, `group_by` (up to two fields), `metric`, optional `filters` | Groups with metric values, group_count and truncated. Use e.g. `{"op":"count"}` or `{"op":"sum","field":"amount"}`; avg, min and max are also supported. |
| run_report | `report_id`, `params` keyed by the report's declared parameter names | Columns, display types, rows, row_count and truncated. The configured maximum bounds the result. |

Example search arguments for the newest ten unpaid invoices above 5,000:

```json
{"entity":"invoice","filters":[{"field":"status","op":"eq","value":"unpaid"},{"field":"amount","op":"gt","value":5000}],"sort":[{"field":"issued_at","direction":"desc"}],"limit":10}
```

## Five-file configuration reference

Copy the [working configuration](config) to a client-specific directory and point `DBC_CONFIG_DIR` there. Use PostgreSQL 16+ with a dedicated login, default read-only sessions and SELECT on approved public-schema tables. Startup verifies privileges including inherited roles, ownership and column grants. Fixed-shape objects reject extra keys. Errors identify the file and config path. Restart after edits.

| File and field | Meaning | Example value from the fixture or equivalent |
| --- | --- | --- |
| connection.driver | Adapter | `"postgres"` |
| host, database | Primary host and database; must agree with the URI | `"localhost"`, `"fieldops"` |
| secret_ref | Environment reference to full credential URI | `"env:DBC_DATABASE_URI"` |
| read_replica | Optional replacement hostname with same port, login, database and TLS settings | `null` or `"replica.internal"` |
| statement_timeout_ms | Connection statement deadline in milliseconds | `5000` |
| entities.entities | Map of logical entity names to definitions | `"customer"` entry |
| table, primary_key, description | Physical table, single key field and human description | `"customers"`, `"id"`, `"Client companies"` |
| fields | Map of exposed column names to field definitions | `"id":{"type":"integer","filterable":true,"sortable":true}` |
| fields.*.type, values | Logical type; enum also lists permitted values | `"decimal"`, or `"type":"enum","values":["unpaid","paid"]` |
| fields.*.filterable, sortable | Permit filtering or sorting when field access also allows it | `true`, `false` |
| fields.*.masked | Output masking rule | `"last4"` on customer.phone |
| hidden_columns | Physical columns excluded from exposed fields | `["tax_id"]` |
| joins | Named related lists | `"tickets":{"entity":"ticket","local":"id","remote":"customer_id"}` |
| joins.*.entity, local, remote | Target alias, current entity field, target match field | `"ticket"`, `"id"`, `"customer_id"` |
| roles.users | Map of verified email to role and scalar user attributes | `"ops.east@fieldops.example":{"role":"ops","region_id":1}` |
| users.*.role, user attributes | Policy name; trusted attributes referenced by its row rules | `"ops"`, `"region_id":1` at the same level |
| roles.roles, entities | Named policies and each policy's logical entity allowlist | `"support"`, `["customer","ticket"]` |
| row_filters, field, equals | Per-entity equality rule binding a field to a trusted user attribute | `"customer":{"field":"region_id","equals":"$user.region_id"}` |
| hidden_fields | Additional fields omitted for this role | `{"customer":["created_at"]}` |
| unmask | Explicit qualified exceptions to entity masks | `["customer.phone"]` |
| default_role | Set the default role to null; unknown identities get no access | `null` |
| reports.reports, description | Map from report ID to definition and human description | `"overdue_jobs"`, `"Overdue jobs for a customer"` |
| allowed_roles, entities_touched | Callable roles and all logical entities scanned | `["admin","ops"]`, `["job","customer"]` |
| params, type, required | Named caller parameters, typed and validated; optional values may be omitted | `"since":{"type":"date","required":true}` |
| params.*.max_length, min | String length cap and numeric lower bound | `"customer_name":{"type":"string","required":false,"max_length":100}`, `"min_amount":{"type":"decimal","required":true,"min":0}` |
| sql | Reviewed SELECT or WITH using bound placeholders | `SELECT id FROM jobs WHERE (:user_region_id IS NULL OR region_id = :user_region_id) ORDER BY id LIMIT :row_limit` |
| _notes | Optional top-level report documentation | `"Region and limit are engine bindings."` |
| limits.max_rows, default_rows | Result ceiling and default search page size | `100`, `25` |
| statement_timeout_ms | Query time budget in milliseconds; keep aligned with the connection timeout | `5000` |
| rate_limit_per_user.requests, per_seconds | Sliding-window request budget and window in seconds | `{"requests":60,"per_seconds":60}` |
| max_filter_values | Bound on filter lists | `50` |
| query_log.enabled, log_filter_values | Write one audit line per call; opt in separately to validated non-text filter values | `{"enabled":true,"log_filter_values":false}` |

### Designing a client's roles

1. Start with the connection document and its secret. From the project root run `npm run introspect -- ./entities.draft.json`. Inspect warnings for sensitive names, missing leading indexes, unsupported types, composite keys and joins. Review the draft before installing it as entities.json. Existing destinations are protected.
2. Omit tables the client does not need. Omit globally private fields from fields and record their names under hidden_columns. Mask partially disclosable fields by default. Grant unmask only to a role with an explicit need.
3. Grant each role its smallest entity set. Bind each regional entity, including related entities, to the user's trusted region. Hidden and effectively masked fields cannot be used to probe values through filtering, sorting, grouping or metrics. Map each email explicitly. Case variants map to the same user.
4. Review every named report for **every** allowed role. Bind caller values, scope every protected table (including joins), review aliases and expressions, and use the engine limit. Startup checks supplement engineer review. Test two regions, hidden fields, related lists, a denied report and a known-missing ID. [Access-control evidence](docs/ACCESS_CONTROL.md) · [Client checklist](docs/CLIENT_ONBOARDING.md)

## Widgets and verification

Search and named reports display a sortable result table with types, mask indicators and truncation. Search navigation calls the host tool with the original query and signed cursor. Report sorting and paging operate within the returned rows. Record lookup displays fields and each permitted related list with its own truncation notice. Aggregate returns structured groups. [Widget integration](docs/WIDGETS_NOTES.md)

| Command from repository root | Coverage and prerequisites |
| --- | --- |
| `docker compose --profile auth up -d postgres keycloak` then `npm test` | Default build and automated suites against the local fixtures, including access control, injection, pagination, OAuth and widget rendering. Set both Keycloak secrets before starting the profile. The widget bridge test requires an installed Chromium browser; set CHROME_BIN if it is outside the detected paths. |
| `npm run test:auth` | Starts the profile and exercises real tokens against the HTTP server. Allow about 1 GiB for the Keycloak container (about 612 MiB observed). |
| `npm run db:perf` then `npm run test:perf` | Separate million-invoice fixture fieldops_perf and benchmark; outside the default suite. |
| `npm run acceptance:summary` | Prints recorded statuses and evidence for acceptance tests 1–6. |
| `npm run lint`, `npm run typecheck`, `npm run build` | ESLint, strict server/test and widget TypeScript checks, compiled server and widget bundles. |

## Status and limits

Local PostgreSQL is the only verified database. The adapter interface is ready; MySQL, SQL Server and MongoDB adapters have not been built. Replica routing and the TLS handshake to an external database remain unverified. TLS supports sslmode=require, verify-ca and verify-full with hostname verification, plus sslrootcert, sslcert and sslkey paths. Reserve sslmode=disable for the local fixture. The recorded combined benchmark p95 was 412.35 ms across 660 requests. [Performance evidence](docs/PERF_RESULTS.md)

Earlier local Claude Desktop and Studio use is recorded; two-client manual acceptance and independent onboarding timing remain pending. ChatGPT needs a public HTTPS endpoint and has not been tested. NitroCloud and deployment are intentionally outside the owner's local-only scope. The optional aggregate bar chart has not been built. Named report SQL needs engineer review: planning and output-name checks cannot prove confidentiality.

The six-tool allowlist excludes free-form SQL to keep identifiers, inputs and permissions reviewable. The database login and transactions are read-only, so writes, schema changes and write approvals are outside the connector. BI dashboards and vector search are outside this template's purpose of bounded operational reads. Query results pass through the host's model. Obtain written client acceptance before using client data. [Runbook](docs/RUNBOOK.md) · [Sign-off form](docs/CLIENT_ONBOARDING.md) · [Requirement status](docs/PRD_TRACEABILITY.md)
