# Database connector implementation plan

Step 0 supplies the application bootstrap and verifies the FieldOps fixture. The following tree describes the finished template. Paths below src/ other than index.ts and app.module.ts are planned work.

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

1. Load the five JSON files before serving requests. Reject unknown keys, invalid types and unresolved entity, field, role or environment references. Report the file and offending path. Resolve the secret in memory and use the configured read replica when available.
2. The adapter interface covers schema/index discovery and bounded reads. The introspection CLI uses the read-only account to draft entities.json for engineer review and flags unindexed filter/sort fields. Add adapters and real service fixtures in their assigned steps.
3. Authenticate with the client's IdP. Map the verified email to a configured role and trusted user attributes. Deny unmapped identities. The query builder applies entity permissions, row predicates and field restrictions to metadata, projections, relations, aggregates and report inputs/outputs. Identifiers come from validated configuration. Bind all caller values.
4. Publish exactly `list_entities`, `describe_entity`, `search_records`, `get_record`, `aggregate` and `run_report`. Bound reads by role, per-user rate limit and timeout. Search uses deterministic sort order and a lookahead row to determine truncation and the next cursor. Cap pages at 100. Reports accept only configured IDs and typed parameters. Log query metadata without credentials or filter values.
5. Exercise the six tools against the seeded database. Cover 20 adversarial role requests, injection values, over-limit pagination and p95 below three seconds on an indexed million-row fixture. Record Claude and ChatGPT checks in docs/MANUAL_TESTS.md. Time a second engineer configuring another client with the JSON files and README against the four-hour target.

## NitroStack conventions and source paths

The CLI ships its examples under `node_modules/@nitrostack/cli/templates/`. Paths beginning with a preset name below are relative to that directory. A nearby independent example uses the same module/controller pattern in `../Task Third/neon-mcp-server/src/modules/class1/class1.tools.ts`.

| Concern | Convention and source |
| --- | --- |
| Scaffold and start | Generate the TypeScript starter with `nitrostack-cli init <name> --preset starter`. In `typescript-starter/src/index.ts`, the factory creates the decorated root module and the server calls `start()`. Our entry points are `src/index.ts` and `src/app.module.ts`. [CLI init](https://docs.nitrostack.ai/docs/cli/init) |
| Tool and input | Register the controller class in the feature module's `controllers` and import that module into the root. Decorate each method with `ToolDecorator as Tool`, supplying a name, description and Zod `inputSchema`. The handler receives parsed input and an `ExecutionContext`. See `typescript-starter/src/modules/calculator/calculator.module.ts` and `calculator.tools.ts` in the same directory. |
| MCP Apps components | Attach `@Widget('route-name')` to a tool, implement the matching page in `src/widgets/app/route-name/page.tsx`, and register its URI in `src/widgets/widget-manifest.json`. The starter reads the result through `useWidgetSDK().getToolOutput()`. See `typescript-starter/src/widgets/app/calculator-result/page.tsx` and `typescript-starter/src/widgets/widget-manifest.json`. |
| OAuth | Import `OAuthModule.forRoot(...)` in the app module and decorate protected tools with `@UseGuards(OAuthGuard)`. Require verification, configure the resource URI, issuer, audience and provider keys or introspection. Use verified claims for role mapping. See `typescript-oauth/src/app.module.ts`. [SDK OAuth guide](https://docs.nitrostack.ai/docs/sdk/auth/oauth) |
| Studio | Open the project in NitroStudio. Use Tools to call a handler with the schema-generated form. For conversation tests, add or generate cases under Test Cases, review the expected calls, select a model and choose Run All. Inspect arguments and outcomes in Results & Runs. Configure the project identity under Authentication for role-specific cases. [Tools](https://docs.nitrostack.ai/docs/studio/tools) · [Test Cases](https://docs.nitrostack.ai/docs/studio/test-cases) · [Authentication](https://docs.nitrostack.ai/docs/studio/authentication) |
| NitroCloud | Set runtime secrets on the app. Sign in to NitroCloud in Studio, link the project to its app under Deployments, then deploy. Studio builds and uploads the bundle. Check the deployment status and use the app URL plus `/mcp`. Confirm private database reachability before client rollout. [Deployments](https://docs.nitrostack.ai/docs/studio/deployments) · [Cloud dashboard](https://docs.nitrostack.ai/docs/cloud/dashboard) |

The local specification is `Templates_Agency_Kit (1).pdf`, pages 1–3. Studio tests, production deployment and client onboarding belong to later steps.
