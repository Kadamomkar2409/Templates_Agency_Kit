# Database Connector: Postgres starter

Real database, real data, read-only account. No mocks.

## Run
    cp .env.example .env

Set independent random values for `POSTGRES_ADMIN_PASSWORD` and `CONNECTOR_RO_PASSWORD` in the local `.env`. Put the same connector password, percent-encoded, into the fixture URI in `DBC_DATABASE_URI`. The admin password is for local provisioning and integration-test setup. Keep database provisioning credentials out of client application environments.

Set `DBC_CURSOR_SECRET` to a separate cryptographically random signing key of at least 32 characters. Use the same key across instances serving one client. Changing the key invalidates outstanding pagination cursors. The server checks it at startup.

    docker compose --env-file .env up -d --wait
    # verify the read-only account:
    docker exec -it dbc-postgres psql -U connector_ro -d fieldops -c "SELECT count(*) FROM jobs;"
    docker exec -it dbc-postgres psql -U connector_ro -d fieldops -c "DELETE FROM jobs WHERE false;"   # must fail

## Bootstrap checks

With Node.js 22.13 or later and the local database healthy, run:

    npm ci
    npm test
    npm run lint
    npm run typecheck

The test suite connects over TCP using the read-only password. The [implementation plan](docs/PLAN.md) records the six planned tools, module layout and NitroStack source references.

## Perf data (acceptance test 4)
    npm run db:perf
    npm run test:perf
    npm run acceptance:summary

The benchmark uses the isolated `fieldops_perf` database. See [measured latency and query plans](docs/PERF_RESULTS.md).

## Config
The server loads the five JSON documents from `./config` before starting MCP. Set
`DBC_CONFIG_DIR` to use another directory. Relative paths are resolved from the working
directory. The URI supplies the client's read-only account, password, port and TLS options. In existing client
copies, remove `port`, `user` and `ssl` from `connection.json`. Its keys are now
`driver`, `host`, `database`, `secret_ref` (an `env:NAME` reference), `read_replica`
and `statement_timeout_ms`. Rename each entity's `relations` key to `joins`,
preserving the target entity and the local and remote field names.
Validation errors identify the file and JSON path, for example
`roles.json $.roles.ops.row_filters.job.field: unknown field on job`.

The checked-in files give a complete working example. Fixed-shape objects reject extra
keys. Each user entry requires a role and can define scalar attributes for row policies.
A report declares each caller-supplied SQL parameter in `params`. The engine owns
`:row_limit` and `:user_region_id`. Reports return up to `limits.max_rows` and use one extra row to detect truncation. The region is NULL for unrestricted reads. Use it to scope every protected table, including joins.

Report SQL is engineer-reviewed code. Before enabling a report, review its joins, aliases, functions, and predicates for every allowed role. Startup checks statement tokens, compares the PostgreSQL plan with the declared tables, and inspects output names for restricted fields. These checks provide a safety net. They cannot prove that a predicate enforces the intended scope or that an alias or expression preserves field confidentiality.

## Connect a PostgreSQL database

Use PostgreSQL 16 or later with a dedicated login whose sessions default to read-only. Grant SELECT on the required tables in the public schema. The server verifies a new pooled session before using it. Startup fails if the login can write or perform DDL in that schema, including through inherited roles, ownership or column grants.

Set the environment variable named in `secret_ref` to a full `postgresql://USER:PASSWORD@HOST:PORT/DATABASE?sslmode=require` URI. Percent-encode the credentials. The primary host and database must agree with the JSON. An optional `read_replica` is a hostname that uses the same account, port, database and TLS configuration. A replica connection failure stops startup. Every session uses the configured statement timeout.

TLS verifies the server certificate and hostname by default. The PostgreSQL adapter accepts `sslmode=require`, `verify-ca` and `verify-full` with hostname verification, and `sslrootcert`, `sslcert` and `sslkey` file paths. Use `sslmode=disable` for the local Compose fixture. Keep the URI in the environment.

## Draft the entity mapping

    npm run introspect -- ./entities.draft.json

The command needs the connection document and its URI. If the config directory already contains an entity map, the draft uses its aliases, hidden columns and masks. It discovers table names, supported field types, single-column keys and foreign-key joins. Filter and sort flags require a usable leading B-tree key. Review the warnings for sensitive names, missing indexes, keyless tables and large tables with likely unindexed filters. Unsupported columns, keys and joins are identified for review. The current entity format requires one primary-key field.

Review the draft alongside the client's roles and reports, then remove fields and tables the client should not expose. An existing destination is protected, including the active `config/entities.json`. Pass `--force` only for an intentional replacement.

## Hosting (not covered in this build)

The server runs locally. A future host would need a Node.js runtime, network access to the database, an HTTPS endpoint and an OAuth identity provider for remote clients. NitroCloud was intentionally not used.

## Local discovery tools

Set `DBC_DEV_USER_EMAIL` in the local `.env` to a configured email such as `support@fieldops.example` and restart the stdio server. An unset or unknown email sees no entities. Remove the variable in production. This development identity is for local stdio and Studio. Local HTTP authenticates each request through OAuth. See [the Studio walkthrough](docs/STUDIO.md).

## Local HTTP sign-in

The optional Compose `auth` profile starts a loopback Keycloak fixture with a 1 GiB container limit. It used about 612 MiB during local verification. PostgreSQL and stdio development can run without it. Before the full test suite, configure the fixture credentials and start the profile. See [OAuth setup and provider requirements](docs/AUTH.md).
