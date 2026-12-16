# Database Connector: Postgres starter

Real database, real data, read-only account. No mocks.

## Run
    cp .env.example .env        # change both passwords
    docker compose --env-file .env up -d
    # verify the read-only account:
    docker exec -it dbc-postgres psql -U connector_ro -d fieldops -c "SELECT count(*) FROM jobs;"
    docker exec -it dbc-postgres psql -U connector_ro -d fieldops -c "DELETE FROM jobs;"   # must FAIL

## Perf data (acceptance test 4)
    docker exec -i dbc-postgres psql -U postgres -d fieldops < db/perf/seed-perf.sql

## Config
`config/*.json` follows the Client configuration table in the template. The exact JSON shapes here
are a proposal: keep the engine's schema validation in sync with them.
