import type { PoolClient } from 'pg';
import type { CatalogColumn, CatalogJoin, CatalogTable } from '../database-adapter.js';

export async function readCatalog(client: PoolClient): Promise<CatalogTable[]> {
  // A repeatable snapshot keeps the FK descriptors consistent with the columns.
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try {
    const columns = await client.query<Omit<CatalogColumn, 'name' | 'type'> & {
      name: string | null; type: string | null; table_name: string; estimate: number; pk_order: number | null;
    }>(`
      SELECT t.relname AS table_name, t.reltuples AS estimate, a.attname AS name, typ.typname AS type,
        (SELECT array_agg(e.enumlabel::text ORDER BY e.enumsortorder)
         FROM pg_enum e WHERE e.enumtypid = typ.oid) AS "enumValues",
        (SELECT array_position(k.conkey, a.attnum) FROM pg_constraint k
         WHERE k.conrelid = t.oid AND k.contype = 'p') AS pk_order,
        EXISTS (SELECT FROM pg_index i JOIN pg_class idx ON idx.oid = i.indexrelid
          JOIN pg_am am ON am.oid = idx.relam
          WHERE i.indrelid = t.oid AND i.indisvalid AND i.indisready AND i.indpred IS NULL
            AND i.indkey[0] = a.attnum AND am.amname = 'btree') AS indexed
      FROM pg_namespace n JOIN pg_class t ON t.relnamespace = n.oid
      LEFT JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum > 0 AND NOT a.attisdropped
      LEFT JOIN pg_type typ ON typ.oid = a.atttypid
      WHERE n.nspname = $1 AND t.relkind IN ('r','p','f')
        AND has_schema_privilege(n.oid, 'USAGE') AND has_table_privilege(t.oid, 'SELECT')
      ORDER BY t.relname, a.attnum`, ['public']);
    const relations = await client.query<CatalogJoin & { source: string }>(`
      SELECT k.conname AS name, t.relname AS source, f.relname AS target,
        array_agg(a.attname::text ORDER BY keys.pos) AS local,
        array_agg(b.attname::text ORDER BY keys.pos) AS remote
      FROM pg_constraint k JOIN pg_class t ON t.oid = k.conrelid
      JOIN pg_class f ON f.oid = k.confrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
      CROSS JOIN LATERAL unnest(k.conkey,k.confkey) WITH ORDINALITY AS keys(l,r,pos)
      JOIN pg_attribute a ON a.attrelid=t.oid AND a.attnum=keys.l
      JOIN pg_attribute b ON b.attrelid=f.oid AND b.attnum=keys.r
      WHERE k.contype='f' AND n.nspname=$1 AND f.relnamespace=n.oid
      GROUP BY k.oid,k.conname,t.relname,f.relname ORDER BY t.relname,k.conname`, ['public']);
    const tables = new Map<string, CatalogTable>();
    for (const row of columns.rows) {
      const table: CatalogTable = tables.get(row.table_name) ?? {
        name: row.table_name, estimatedRows: row.estimate, primaryKey: [], columns: [], joins: [],
      };
      tables.set(table.name, table);
      if (row.name === null || row.type === null) continue;
      table.columns.push({ name: row.name, type: row.type, enumValues: row.enumValues, indexed: row.indexed });
      if (row.pk_order !== null) table.primaryKey[row.pk_order - 1] = row.name;
    }
    for (const { source, ...join } of relations.rows) tables.get(source)?.joins.push(join);
    await client.query('COMMIT');
    return [...tables.values()];
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}
