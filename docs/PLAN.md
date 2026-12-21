# Database connector implementation plan

Step 0 supplies the application bootstrap and verifies the FieldOps fixture. The following tree describes the finished template. Step 1 implements startup configuration validation and the report placeholder tokenizer. Step 2 adds the database-neutral adapter and parameterized-plan contracts, the PostgreSQL pool and the introspection CLI. Steps 3a and 3b implement scoped search, lookup with configured joins, and grouped metrics. Step 4a exposes list_entities and describe_entity over stdio with email-based role resolution. Step 4b exposes all six tools with per-user rate limits and a local JSON-lines query log. Step 5 verifies role filters and masking through the compiled stdio tools. See [Access control](ACCESS_CONTROL.md). Additional drivers remain planned work.

```text
config/                 connection.json, entities.json, roles.json, reports.json, limits.json
db/init/                schema, seed data and read-only account provisioning
db/perf/                indexed million-row fixture
docker-compose.yml      local services used by integration tests
src/
  index.ts              application entry point
  app.module.ts         root module and registration
  config/               strict startup schemas and cross-file validation
  adapters/             read-only driver interface
    postgres/           PostgreSQL implementation
    mysql/              MySQL implementation
    sqlserver/          SQL Server implementation
    mongodb/            MongoDB implementation
  cli/                  live schema introspection and entity draft generation
  query/                projections, predicates, aggregation, pagination and named reports
  access/               role resolution, row policies, field visibility and masking
  auth/                 client IdP integration and authenticated identity mapping
  modules/connector/    NitroStack module, six tool handlers and input schemas
  audit/                query metadata, timing and per-user limits
  widgets/app/          sortable paged result table, record card, optional aggregate chart
  widgets/widget-manifest.json
tests/
  unit/                 config validation and pure policy/query compilation
  integration/          real Compose databases, adapter contracts, OAuth with Keycloak
  acceptance/           role boundaries, parameter binding, cursor behavior and latency
docs/                   plan, decisions, runbook, manual checks and timed client walkthrough
README.md               install, configure and operate a client instance
```

## Verified database baseline

The step 0 PostgreSQL 16 fixture produced the following baseline under the `connector_ro` login. The session reported a 5s statement timeout and read-only transactions by default. PostgreSQL rejected both zero-row write probes on jobs with SQLSTATE 25006.

| regions | customers | technicians | jobs | invoices | tickets |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 4 | 50 | 8 | 300 | 600 | 250 |

## Module boundaries

Project step 3a implements the internal search and primary-key lookup paths. `src/query/records.ts` accepts a mandatory resolved `AccessContext` and builds a `ParameterizedPlan<ReadOperation>`. The PostgreSQL adapter renders the plan and binds its values. Search returns visible rows, column metadata, row count, truncation and a signed continuation token. The unrestricted context factory lives under tests. Step 3b adds scoped aggregation and one ordered, parameterised lookup per permitted join. The discovery handlers in `src/modules/connector/` use the role resolver in `src/access/resolver.ts`. Step 3c validates named reports against PostgreSQL before serving requests and provides role-scoped execution in `src/query/reports.ts`. Step 4b registers the remaining handlers. Step 6 authenticates local HTTP requests with the client IdP and resolves verified emails through the same policy.

Search accepts AND-ed `filters` entries with `field`, `op` and `value`, and ordered `sort` entries with `field` and `direction` (`asc` or `desc`). Omit filters for an unfiltered search. `in` takes a nonempty bounded list, `between` includes both endpoints, and `is_null` defaults to true (false tests for a present value). Internal callers can narrow the projection separately from the five PRD request inputs.

1. Load the five JSON files before serving requests. Reject unknown keys, invalid types and unresolved entity, field, role or environment references. Report the file and offending path. Resolve the secret in memory and use the configured read replica when available.
2. The adapter interface covers schema/index discovery and bounded reads. The introspection CLI uses the read-only account to draft entities.json for engineer review and flags unindexed filter/sort fields. Add adapters and real service fixtures in their assigned steps.
3. Authenticate with the client's IdP. Map the verified email to a configured role and trusted user attributes. Deny unmapped email addresses. The default role remains null unless a client explicitly configures one. The query builder applies entity permissions, row predicates and field restrictions to metadata, projections, joins, aggregates and report inputs/outputs. Identifiers come from validated configuration. Bind all caller values.
4. Publish exactly `list_entities`, `describe_entity`, `search_records`, `get_record`, `aggregate` and `run_report`. Bound reads by role, per-user rate limit and timeout. Search uses deterministic sort order and a lookahead row to determine truncation and the next cursor. Cap pages at 100. Reports accept only configured IDs and typed parameters. Log query metadata without credentials or filter values.
5. Exercise the six tools against the seeded database. Cover 20 adversarial role requests, injection values, over-limit pagination and p95 below three seconds on an indexed million-row fixture. Record local Claude Desktop and NitroStack Studio checks in docs/MANUAL_TESTS.md. The remote ChatGPT check is outside this build. Time a second engineer configuring another client with the JSON files and README against the four-hour target.

## NitroStack conventions and source paths

The CLI ships its examples under `node_modules/@nitrostack/cli/templates/`. Paths beginning with a preset name below are relative to that directory. A nearby independent example uses the same module/controller pattern in `../Task Third/neon-mcp-server/src/modules/class1/class1.tools.ts`.

| Concern | Convention and source |
| --- | --- |
| Scaffold and start | Generate the TypeScript starter with `nitrostack-cli init <name> --preset starter`. In `typescript-starter/src/index.ts`, the factory creates the decorated root module and the server calls `start()`. Our stdio entry point uses direct SDK module registration to keep the catalog tools-only. [CLI init](https://docs.nitrostack.ai/docs/cli/init) |
| Tool and input | Register the controller class in the feature module's `controllers` and import that module into the root. Decorate each method with `ToolDecorator as Tool`, supplying a name, description and Zod `inputSchema`. The handler receives parsed input and an `ExecutionContext`. See `typescript-starter/src/modules/calculator/calculator.module.ts` and `calculator.tools.ts` in the same directory. |
| MCP Apps components | Attach `@Widget('route-name')` to a tool, implement the matching page in `src/widgets/app/route-name/page.tsx`, and register its URI in `src/widgets/widget-manifest.json`. The starter reads the result through `useWidgetSDK().getToolOutput()`. See `typescript-starter/src/widgets/app/calculator-result/page.tsx` and `typescript-starter/src/widgets/widget-manifest.json`. |
| OAuth | Import `OAuthModule.forRoot(...)` in the app module and decorate protected tools with `@UseGuards(OAuthGuard)`. Require verification, configure the resource URI, issuer, audience and provider keys or introspection. Use verified claims for role mapping. See `typescript-oauth/src/app.module.ts`. [SDK OAuth guide](https://docs.nitrostack.ai/docs/sdk/auth/oauth) |
| Studio | Open the local project in NitroStack Studio. Use Tools to call a handler with the schema-generated form. For conversation tests, add or generate cases under Test Cases, review the expected calls, select a model and choose Run All. Inspect arguments and outcomes in Results & Runs. Configure the project identity under Authentication for role-specific cases. [Tools](https://docs.nitrostack.ai/docs/studio/tools) · [Test Cases](https://docs.nitrostack.ai/docs/studio/test-cases) · [Authentication](https://docs.nitrostack.ai/docs/studio/authentication) |

## Local run and verification

1. Install dependencies with `npm ci` and configure the local environment as described in the README.
2. Start the seeded PostgreSQL service with `docker compose --env-file .env up -d --wait`. Enable the auth profile for the full suite. See [local OAuth setup](AUTH.md).
3. Use `npm run dev` for development. Open the project directory in NitroStack Studio, select the local server and exercise its tools. Use Claude Desktop for the local client check.
4. Run `npm test`, `npm run lint`, `npm run typecheck` and `npm run build` locally for implementation steps.

The local root document `PRD.md` governs product requirements subject to the owner's local-only scope decision. Update [PRD traceability](PRD_TRACEABILITY.md) after each project step.

## Pilot measurement by PRD build step

- **Build step 2, query builder and tools.** Emit one query-log event per tool call. Record timestamp (UTC), user (stable identifier), role, tool, entity when applicable, returned row count, duration and success. A sanitized failure category supports incident review. Omit filter values by default and keep credentials, SQL parameter values and row contents out of the log.
- **Build step 6, verification.** Check complete events for successful, denied and failed calls against the seeded service. Verify that the default events contain no filter values.
- **Build step 7, operations runbook.** Plan an operator-only `npm run metrics` script that reads the query log for one client and one UTC week. Print distinct active users, queries per active user, and failed calls grouped by category for incident review. Count an active user once per week if they completed a successful query. Divide successful queries by that user count, reporting no activity for an empty week. Use the client's seat count for the same period to compute adoption. Reconcile error groups with confirmed incidents. Deployment-hour measurement is outside the local build. The script is planned work.

## Risks and mitigations

| Risk | Planned action |
| --- | --- |
| Routing to a private database (fixed outbound IP or tunnel) | not evaluated, out of scope for this build; documented for later |
| Expensive reads | During introspection flag filter and sort fields without suitable index coverage. For example, the fixture exposes `job.title` for filtering without an index on it. Rehearse representative queries with the timeout and performance fixture. |
| Requests for arbitrary SQL | Collect the business question and have an engineer define and review a parameterized named report. Expose only its ID and declared arguments. |
| Data processing location | Written client acceptance for a future hosted rollout is deferred under the local-only scope decision. |

Step 10a records PostgreSQL latency in [PERF_RESULTS.md](PERF_RESULTS.md). Run `npm run acceptance:summary` for the six recorded acceptance statuses and evidence files.

Step 7 attaches the result table to search and reports and the record card to lookup. Search paging and sorting call the scoped tool through the host. Reports page and sort their returned rows locally.
