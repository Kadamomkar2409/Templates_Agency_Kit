import type { ClientBase } from 'pg';

export class DatabaseAccessError extends Error {}

export async function verifySession(client: ClientBase): Promise<void> {
  const session = await client.query<{ readonly: boolean }>(
    "SELECT current_setting('transaction_read_only')::boolean AS readonly",
  );
  if (!session.rows[0].readonly) throw new DatabaseAccessError('PostgreSQL session must be read-only');

  // Inspect the entire exposed namespace, including tables outside entities.json.
  // PostgreSQL ACL predicates include PUBLIC and inherited grants. Also inspect
  // roles reachable via SET ROLE, including memberships without inheritance.
  const privileges = await client.query<{ unsafe: boolean }>(`
    SELECT EXISTS (
      SELECT FROM pg_roles r, pg_namespace n
      WHERE n.nspname = $1 AND (pg_has_role(session_user, r.oid, 'SET') OR pg_has_role(current_user, r.oid, 'SET'))
        AND (r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls
          OR has_database_privilege(r.oid, current_database(), 'CREATE')
          OR has_schema_privilege(r.oid, n.oid, 'CREATE')
          OR pg_has_role(r.oid, n.nspowner, 'USAGE')
          OR EXISTS (
            SELECT FROM pg_class t WHERE t.relnamespace = n.oid
              AND t.relkind IN ('r','p','v','m','f')
              AND (pg_has_role(r.oid, t.relowner, 'USAGE')
                OR has_table_privilege(r.oid, t.oid, 'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES')
                OR has_any_column_privilege(r.oid, t.oid, 'INSERT,UPDATE,REFERENCES'))
          ))
    ) AS unsafe`, ['public']);
  if (privileges.rows[0].unsafe) throw new DatabaseAccessError('PostgreSQL role has effective write or DDL privileges in the exposed schema');
}
