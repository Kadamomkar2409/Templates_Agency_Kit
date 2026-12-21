import { channel } from 'node:diagnostics_channel';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import type { ConnectorConfig } from '../../config/loader.js';
import type { BoundValue, ParameterizedPlan, ResultRow } from '../../query/plan.js';
import type { RecordOperation } from '../../query/read-plan.js';
import { renderAggregate, renderRead } from './read-sql.js';
import type { CatalogTable, DatabaseAdapter } from '../database-adapter.js';
import { readCatalog } from './catalog.js';
import { DatabaseAccessError, verifySession } from './permissions.js';

const observedQuery = channel('nitrostack.connector.postgres.query');
type QueryObserver = (sql: string, parameters: readonly BoundValue[]) => void;
export class PostgresAdapter implements DatabaseAdapter<string | RecordOperation> {
  readonly #pool: pg.Pool;
  #closing?: Promise<void>;
  constructor(connection: ConnectorConfig['connection'], private readonly observer?: QueryObserver) {
    if (connection.driver !== 'postgres') throw new Error('This installation supports only the PostgreSQL adapter');
    const endpoint = connection.endpoint;
    try {
      const pem = (path?: string) => path ? readFileSync(path) : undefined;
      this.#pool = new pg.Pool({
        host: (connection.read_replica ?? connection.host).replace(/^\[|\]$/g, ''),
        database: connection.database,
        user: endpoint.user,
        password: endpoint.password,
        port: endpoint.port ?? 5432,
        ssl: endpoint.sslmode === 'disable' ? false : {
          rejectUnauthorized: true,
          ca: pem(endpoint.rootCertificate), cert: pem(endpoint.certificate), key: pem(endpoint.key),
        },
        options: '-c search_path=pg_catalog,public',
        statement_timeout: connection.statement_timeout_ms,
        connectionTimeoutMillis: 5000,
        allowExitOnIdle: true,
        onConnect: verifySession,
      });
    } catch {
      throw new DatabaseAccessError('Cannot initialize PostgreSQL pool. Check TLS certificate settings');
    }
    this.#pool.on('error', () => console.error('PostgreSQL idle session disconnected'));
  }

  #observe(sql: string, parameters: readonly BoundValue[]) {
    this.observer?.(sql, parameters);
    if (observedQuery.hasSubscribers) observedQuery.publish({ sql, parameters });
  }

  async #use<T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
    let client: pg.PoolClient;
    try {
      client = await this.#pool.connect();
    } catch (error) {
      if (error instanceof DatabaseAccessError) throw error;
      if ((error as NodeJS.ErrnoException).code === 'ECONNREFUSED') {
        throw new DatabaseAccessError('PostgreSQL connection refused at configured host and port');
      }
      if (error instanceof Error && /ssl|tls|certificat/i.test(error.message)) {
        throw new DatabaseAccessError('PostgreSQL TLS negotiation failed. Check server support and certificates');
      }
      throw new DatabaseAccessError('PostgreSQL connection failed. Check host, port, TLS and credentials');
    }
    try {
      return await work(client);
    } catch (error) {
      if ((error as { code?: string }).code === '57014') throw new DatabaseAccessError('PostgreSQL statement timed out or was cancelled');
      throw new DatabaseAccessError('PostgreSQL read failed');
    } finally {
      client.release();
    }
  }

  async connect(): Promise<void> {
    await this.#use(async () => undefined);
  }
  close(): Promise<void> {
    return this.#closing ??= this.#pool.end();
  }
  async onApplicationShutdown(): Promise<void> {
    await this.close();
  }
  async healthCheck(): Promise<boolean> {
    try {
      return await this.#use(async client => (await client.query('SELECT 1')).rowCount === 1);
    } catch {
      return false;
    }
  }
  introspect(): Promise<CatalogTable[]> {
    return this.#use(readCatalog);
  }
  readReport(text: string, parameters: readonly BoundValue[]) {
    return this.#use(async client => {
      await client.query('BEGIN READ ONLY');
      try {
        const statement = { text, values: [...parameters], queryMode: 'extended' };
        this.#observe(text, parameters);
        const result = await client.query<ResultRow>(statement);
        await client.query('COMMIT');
        const types: Record<number, string> = { 20:'integer', 21:'integer', 23:'integer', 700:'decimal', 701:'decimal',
          1700:'decimal', 1082:'date', 1114:'timestamp', 1184:'timestamp' };
        const column_types = Object.fromEntries(result.fields.map(f => [f.name, types[f.dataTypeID] ?? 'string']));
        return { columns: result.fields.map(field => field.name), column_types, rows: result.rows };
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      }
    });
  }
  execute(plan: ParameterizedPlan<string | RecordOperation>): Promise<ResultRow[]> {
    return this.#use(async client => {
      const op = plan.operation;
      const text = typeof op === 'string' ? op : 'metric' in op ? renderAggregate(op) : renderRead(op);
      const statement = { text, values: [...plan.parameters], queryMode: 'extended' };
      if (typeof plan.operation !== 'string') {
        for (const predicate of plan.operation.predicates) {
          if (predicate.op === 'contains') {
            const i = predicate.slots[0] - 1;
            statement.values[i] = '%' + String(statement.values[i]).replace(/[!%_]/g, '!$&') + '%';
          }
        }
      }
      this.#observe(statement.text, [...statement.values]);
      const result = await client.query<ResultRow>(statement);
      return result.rows;
    });
  }
}
