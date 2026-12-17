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
`config/*.json` follows the Client configuration table in the template. The exact JSON shapes here
are a proposal: keep the engine's schema validation in sync with them.
