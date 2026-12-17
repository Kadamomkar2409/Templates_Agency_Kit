# Database Connector: Postgres starter

Real database, real data, read-only account. No mocks.

## Run
    cp .env.example .env

Set independent random values for `POSTGRES_ADMIN_PASSWORD` and `CONNECTOR_RO_PASSWORD` in the local `.env`. Set `DBC_PG_PASSWORD` to the same value as `CONNECTOR_RO_PASSWORD` before the first database startup.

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
    docker exec -i dbc-postgres psql -U postgres -d fieldops < db/perf/seed-perf.sql

## Config
The server loads the five JSON documents from `./config` before starting MCP. Set
`DBC_CONFIG_DIR` to use another directory. Relative paths are resolved from the working
directory. The loader fixes the database account to `connector_ro`. In existing client
copies, remove `port`, `user` and `ssl` from `connection.json`. Its keys are now
`driver`, `host`, `database`, `secret_ref` (an `env:NAME` reference), `read_replica`
and `statement_timeout_ms`. Rename each entity's `relations` key to `joins`,
preserving the target entity and the local and remote field names.
Validation errors identify the file and JSON path, for example
`roles.json $.roles.ops.row_filters.job.field: unknown field on job`.

The checked-in files give a complete working example. Fixed-shape objects reject extra
keys. Each user entry requires a role and can define scalar attributes for row policies.
A report declares each caller-supplied SQL parameter in `params`. The engine owns
`:row_limit` and `:user_region_id`.
