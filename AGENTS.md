# Database Connector: Private Connectors engine (NitroStack)

## Goal
A reusable MCP server template that turns a client's database into role-scoped, READ-ONLY tools used inside Claude and ChatGPT as a custom connector. A second client must be configurable in under 4 hours by an engineer who did not build it, using only JSON config files and the README.

## Tools to expose (exactly these six)
list_entities(), describe_entity(entity), search_records(entity, filters, sort, limit, cursor), get_record(entity, id), aggregate(entity, group_by, metric, filters), run_report(report_id, params). Search caps limit at 100 and returns rows, the next cursor and the truncated flag.

## Config files (config/), validated at startup with strict schemas; invalid config must fail with a clear message
connection.json, entities.json, roles.json, reports.json, limits.json.

## HARD RULES (never break these)
1. NO MOCKS. No mocked database, no fake adapters, no stubbed auth, no hard-coded sample results, no "TODO: implement later" in shipped code paths. Tests run against real services started by docker-compose (Postgres first; MySQL, SQL Server, MongoDB, Keycloak when their steps arrive). If something truly cannot be done in this environment, write it in docs/BLOCKERS.md with the exact reason. Never fake it.
2. READ-ONLY. No writes, no schema changes, no free-form SQL written by the model. The connector uses ONLY the client's verified read-only DB account from its secret URI. The local fixture names that account connector_ro. Never use admin credentials in the connector.
3. Every query is parameterised. Filter values are NEVER concatenated into a query string. Identifiers (table/column names) come only from the validated config allowlist, never from user input.
4. Role entity, row and field restrictions are enforced in the query builder, not in prompts or tool descriptions.
5. Results above the row limit return truncated=true plus a cursor.
6. Secrets come from environment variables; never commit .env or print secrets in logs.
7. Use the NitroStack SDK (@nitrostack/core) conventions already present in this repo or its docs for tools, MCP Apps components and OAuth, and NitroStack Studio for local testing. Do NOT use NitroCloud or any other hosted NitroStack product. This build is developed and verified locally only; nothing is deployed. Do NOT invent NitroStack APIs from memory: read the installed package, its docs and the existing examples first.

## WORKFLOW RULES
- EFFICIENCY: read only files relevant to the step; don't re-read files you just wrote; while developing run targeted tests only; run the full suite, lint, typecheck and build ONCE at the end, with a concise test reporter (summary plus failures only); no narration, never print file contents; edit traceability, PLAN and DECISIONS with short row-level edits; final report max 12 lines.
- Work autonomously. Do not ask me questions. When a decision is needed, choose the safest reasonable option and record it in docs/DECISIONS.md (decision, alternatives, reason).
- Work on the CURRENT STEP only. Do not start later steps.
- Write the tests first or alongside the code. A step is done only when its tests pass when you run them yourself.
- If a test fails, fix the cause and re-run. Do not weaken or delete a test to make it pass.
- After each step: run the full test suite, commit, push, then print a report: what you built, files changed, tests run with results, decisions made, and anything unresolved.
- TypeScript strict mode. No `any` unless justified in a comment. Lint and typecheck must pass.
- GIT: Never commit .env, secrets, node_modules, PDFs or build output. After each step, commit with a message "feat(step-N): <summary>" and run `git push origin main`. If the push fails, report the exact error and stop; do not try workarounds like force-pushing, rewriting history, or changing remotes.
- ENVIRONMENT: Windows with PowerShell 5.1. Do NOT chain commands with &&; run them separately or use `;`. The project path contains a space (E:\Nitrostack\T5 Templates_Agency_Kit), so always quote paths. Docker Desktop is the Docker runtime. Use cross-platform npm scripts (no bash-only commands) so the project also works on Linux and CI.
- REFERENCE: PRD.md in the repo root (local only, never committed) is the source of truth. Every step must stay inside its scope: In/Out lists, the six tools, the five config files, access rules, UI components, build steps, acceptance tests and pilot metrics. If a decision conflicts with the PRD, the PRD wins and the conflict is recorded in docs/DECISIONS.md. After every step, update docs/PRD_TRACEABILITY.md.
- SCOPE (owner decision, overrides PRD.md where they conflict): no deployment work. Where the PRD mentions NitroCloud, hosting or deployment, mark the requirement "out of scope (owner decision)" in docs/PRD_TRACEABILITY.md, record it in docs/DECISIONS.md, and keep a short note in the README for later.

## DEFINITION OF DONE (the project)
Acceptance tests, all automated except where marked manual:
1. A user in role A cannot retrieve an entity, row or field restricted to role B, across 20 adversarial prompts/requests.
2. Injection attempts in filter values never change the executed query.
3. A result above the row limit returns the truncated flag and a cursor.
4. p95 response under 3 seconds on an indexed 1-million-row table.
5. Works in both Claude and ChatGPT (MANUAL: provide a checklist in docs/MANUAL_TESTS.md).
6. A second client is configured in under 4 hours by someone who did not build it (MANUAL: provide a timed walkthrough in docs/).
