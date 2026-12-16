#!/bin/bash
# Creates the connector's read-only account. The connector must never use any other DB login.
set -e
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<SQL
CREATE ROLE connector_ro LOGIN PASSWORD '${CONNECTOR_RO_PASSWORD}'
  NOSUPERUSER NOCREATEDB NOCREATEROLE;
ALTER ROLE connector_ro SET default_transaction_read_only = on;
ALTER ROLE connector_ro SET statement_timeout = '5s';
GRANT CONNECT ON DATABASE ${POSTGRES_DB} TO connector_ro;
GRANT USAGE ON SCHEMA public TO connector_ro;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO connector_ro;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO connector_ro;
SQL
