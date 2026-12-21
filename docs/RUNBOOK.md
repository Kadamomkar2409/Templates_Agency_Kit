# Operator runbook

## Run locally

**Stdio.** Follow the [README quickstart](../README.md). Build with `npm run build`. From the project directory the compiled stdio command is `node --env-file=.env dist/index.js`. It waits for an MCP client on stdin. Let Studio or Claude Desktop launch it. Set one mapped DBC_DEV_USER_EMAIL per development process and restart it when switching users.

**HTTP.** Remove DBC_DEV_USER_EMAIL from both .env and the launching environment. Set both DBC_KC_* secrets before the first realm import and the three DBC_OAUTH_* entries from .env.example. Run `docker compose --profile auth up -d postgres keycloak`. Set `$env:MCP_TRANSPORT_TYPE='http'` in PowerShell or `export MCP_TRANSPORT_TYPE=http` on Linux, then run `npm start`. Connect to `http://127.0.0.1:8181/mcp`. Use the registered callback, authorization code with PKCE and a connector-audience access token on each request. The server checks the signature, issuer, audience, expiry, optional not-before, subject and verified email. Role and region come from the email mapping. Run `npm run test:auth` for the automated local exercise. Close the shell or clear the transport override before returning to stdio. Stop Keycloak with `docker compose --profile auth stop keycloak`. [Provider and local callback settings](AUTH.md)

### Claude Desktop on Windows

Build first. Find Node with `(Get-Command node).Source`. Open Claude Desktop's developer settings and edit claude_desktop_config.json (normally under %APPDATA%\Claude). Merge this entry into mcpServers, replacing the example paths. As in the stdio integration tests, launch the Node executable with an env file and the compiled server entry, setting development mode, identity, config directory and log destination. Absolute paths avoid depending on Desktop's launch directory for these files.

```json
{
  "mcpServers": {
    "fieldops": {
      "command": "C:\\Program Files\\nodejs\\node.exe",
      "args": ["--env-file=C:\\path to\\connector\\.env", "C:\\path to\\connector\\dist\\index.js"],
      "env": {
        "NODE_ENV": "development",
        "MCP_TRANSPORT_TYPE": "stdio",
        "DBC_DEV_USER_EMAIL": "support@fieldops.example",
        "DBC_CONFIG_DIR": "C:\\path to\\connector\\config",
        "DBC_QUERY_LOG": "C:\\path to\\connector\\logs\\claude.log"
      }
    }
  }
}
```

The private env file supplies `DBC_DATABASE_URI=postgresql://connector_ro:<encoded-password>@localhost:5432/fieldops?sslmode=disable` and `DBC_CURSOR_SECRET=<independent-random-secret>`. Keep provisioning and fixture secrets out of client environments. Fully quit and reopen Desktop, run list_entities, and compare with the expected role. ChatGPT requires a public HTTPS endpoint; none is set up here. [Manual test sheet](MANUAL_TESTS.md)

## Rotate a database credential

1. Inventory processes using connection.secret_ref and arrange a maintenance window. Stop the connectors to close their pooled sessions.
2. Have the database owner rotate the dedicated read-only login using a protected password prompt (for example interactive psql `\password connector_ro`). Preserve grants and read-only defaults. Editing Compose variables alone does not change an existing database login.
3. Update the referenced URI secret with the percent-encoded password and, for the fixture, CONNECTOR_RO_PASSWORD. Keep the independent cursor key. Keep the password out of JSON, command histories and logs.
4. Restart each connector. Verify startup privilege checks, one permitted read and one expected denial. If reconnection fails, reconcile the database password and secret with the database owner.

## Change a client configuration

| Change | Procedure | Checks |
| --- | --- | --- |
| Add a role | Add a roles.roles policy, allowlist entities, bind row rules on each scoped entity, hide fields and justify any unmask exceptions. Add email mappings with required user attributes. | Invalid references and duplicate normalized emails fail startup. Missing required user attributes deny calls. Compare discovery, cross-region lookup and field visibility for actual users. |
| Add an entity | Generate a new draft with `npm run introspect -- ./entities.draft.json`. Review the single-column key, types, indexed filters/sorts, exclusions, masks and join pairs. Copy approved mappings and grant the intended roles. | Invalid field, key or join references fail configuration checks. Verify discovery, lookup and related collections as privileged and restricted users. |
| Add a report | Declare ID, description, allowed_roles, entities_touched, params and one reviewed SELECT or WITH. Bind parameters. Scope every protected alias and use :row_limit for lookahead. | Startup checks roles, entities and placeholders, rejects semicolons and forbidden keywords in SQL code, plans the query read-only with typed samples, compares planned tables to declarations and checks output names against hidden/masked fields. A scoped role requires :user_region_id. Engineers must still inspect predicates, expressions, aliases and joins. |

Restart with the proposed five-file config before admitting users. Follow errors to the named file or report. Run a permitted and denied read, check the log and restore the prior reviewed configuration if necessary.

## Read the query log and calculate pilot metrics

When enabled, the log writes one JSON object per tool outcome to DBC_QUERY_LOG (default ./logs/query.log). Use `Get-Content .\logs\query.log -Tail 20` on Windows or `tail -n 20 ./logs/query.log` on Linux. Inspect timestamp, user (email when known), role, tool, applicable entity or report_id, row_count, duration_ms, success and error_code. Lookup counts include related rows. Authentication denials can lack a verified identity. Filter values are off by default; opt-in includes eligible validated non-text values. Restrict the log to operators.

There is no metrics script. Collect each process log once for a single client and UTC week, Monday 00:00 inclusive through the following Monday exclusive. Mark incomplete coverage. In a worksheet:

| Metric | Calculation |
| --- | --- |
| Weekly active users and adoption | Keep successful tool calls. Count distinct mapped user emails. Divide this count by the client's licensed seats for the same week and multiply by 100. Obtain seats from the client. Mark the share unavailable for a missing or zero denominator. |
| Queries per active user | Divide those successful tool calls by distinct active users. With 48 successes, eight users and 20 seats, report six calls per user and 40% adoption. Record no activity for an empty week. |
| Incidents | Group failures by error_code, time and affected users. Reconcile with operator reports, distinguish expected denials from faults and count confirmed incidents once per underlying event. Record impact and decision. |
| Engineer hours | Logs do not measure labor. Record local setup time in the walkthrough. Deployment hours remain unevaluated. |

## Troubleshooting

| Symptom | Action |
| --- | --- |
| Docker unavailable | Start Docker Desktop or the Linux engine. Check `docker info` and `docker compose ps`. Wait for healthy PostgreSQL. |
| Wrong dev identity | Check DBC_DEV_USER_EMAIL in the client launch environment and .env. An explicit process variable wins. Restart the stdio process. |
| Missing cursor secret | Set DBC_CURSOR_SECRET to an independent random key of at least 32 characters, restart and start a fresh search. |
| Empty list_entities | Check the email mapping, role entity list and DBC_CONFIG_DIR. Unknown stdio users see an empty list. |
| Rate limit | Inspect requests and per_seconds. Wait a full window before retrying. Check for repeated calls from the same user. |
| Port in use | Check existing listeners and Compose mappings for 5432, 8180 and 8181. Stop the duplicate local service or align connection URI, issuer/JWKS and client URL with the intended ports. |
| Keycloak slow or restarting | Allow headroom for the 1 GiB container in Docker. Inspect `docker compose logs --tail 30 keycloak` locally and wait for realm import. |
| Stale Studio process | Disconnect, stop the old server, rebuild and reconnect from the project root. |
| Config validation fails | Follow the reported file and JSON path. Check extra keys, references, timeout agreement and named report plans. Correct the config and restart. |
| Query times out | Check duration and error category. Have the database owner review the representative query plan and indexed filters/order. Narrow expensive reads or review index coverage. |

## Hosting and data residency

A future host would need a compatible Node runtime, network access to the read-only database, a public HTTPS MCP endpoint and a trusted OAuth IdP. For a private database evaluate a fixed outbound IP with allowlisting or a private tunnel. Hosting, private routing and external TLS handshakes have not been evaluated here. NitroCloud and deployment are outside scope.

Query results pass through the host's model even when the connector runs locally. Confirm the approved host, data classes, processing locations and terms with the client before connecting client data. Obtain [written client acceptance](CLIENT_ONBOARDING.md).
