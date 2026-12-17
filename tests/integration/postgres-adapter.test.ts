import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import pg from 'pg';
import { loadConfig, loadConnection } from '../../src/config/loader.js';
import { PostgresAdapter } from '../../src/adapters/postgres/adapter.js';
import { buildDraft } from '../../src/cli/entity-draft.js';

const connection = loadConnection();
function fromURI(uri: string) {
  const env = connection.secret_ref.slice(4);
  const previous = process.env[env];
  try {
    process.env[env] = uri;
    return loadConnection();
  } finally {
    if (previous === undefined) delete process.env[env];
    else process.env[env] = previous;
  }
}
function fixtureURI(options: { port?: number; tls?: boolean; user?: string; password?: string } = {}) {
  const user = encodeURIComponent(options.user ?? connection.endpoint.user);
  const password = encodeURIComponent(options.password ?? connection.endpoint.password);
  return `postgresql://${user}:${password}@localhost:${options.port ?? 5432}/fieldops?sslmode=${options.tls ? 'require' : 'disable'}`;
}

for (const [scenario, uri, reason] of [
  ['missing URI user', 'postgresql://:sensitive@localhost/fieldops', 'connection URI must contain a user'],
  ['malformed URI', 'private content', 'malformed database connection URI'],
]) {
  test(scenario, () => assert.throws(() => fromURI(uri), { message: 'connection.json $.secret_ref: ' + reason }));
}
test('custom port is honored and an unavailable endpoint fails safely', async t => {
  const cfg = fromURI(fixtureURI({ port: 1 }));
  assert.equal(cfg.endpoint.port, 1);
  const db = new PostgresAdapter(cfg);
  t.after(() => db.close());
  await assert.rejects(db.connect(), { message: 'PostgreSQL connection refused at configured host and port' });
});
test('sslmode=require rejects the non-TLS Compose endpoint', async t => {
  const db = new PostgresAdapter(fromURI(fixtureURI({ tls: true })));
  t.after(() => db.close());
  await assert.rejects(db.connect(), { message: 'PostgreSQL TLS negotiation failed. Check server support and certificates' });
});

test('uses the replica endpoint and binds scalar plan values', async t => {
  const db = new PostgresAdapter({ ...connection, endpoint: connection.endpoint, host: 'unused.invalid', read_replica: '127.0.0.1' });
  t.after(() => db.close());
  await db.connect();
  assert.equal(await db.healthCheck(), true);
  assert.deepEqual(await db.execute({ operation: 'SELECT $1::text AS value', parameters: ["O'Brien"] }), [{ value: "O'Brien" }]);
});

test('configured timeout cancels pg_sleep across concurrent pooled sessions', async t => {
  const db = new PostgresAdapter({ ...connection, endpoint: connection.endpoint, statement_timeout_ms: 200 });
  t.after(() => db.close());
  await Promise.all(Array.from({ length: 3 }, () => assert.rejects(
    db.execute({ operation: 'SELECT pg_sleep($1)', parameters: [1] }),
    { message: 'PostgreSQL statement timed out or was cancelled' },
  )));
  assert.equal(await db.healthCheck(), true);
});

function adminClient() {
  return new pg.Client({ host: '127.0.0.1', port: 5432, database: 'fieldops', user: 'postgres',
    password: process.env.POSTGRES_ADMIN_PASSWORD, connectionTimeoutMillis: 5000 });
}

for (const scenario of ['custom read-only login', 'read-write session', 'one-table DELETE grant',
  'inherited one-column UPDATE grant', 'schema CREATE privilege', 'table ownership'] as const) {
  test((scenario === 'custom read-only login' ? 'accepts ' : 'refuses ') + scenario, async () => {
    const admin = adminClient();
    await admin.connect();
    const id = randomBytes(8).toString('hex');
    const user = 'test_reader_' + id;
    const group = 'test_grants_' + id;
    const password = randomBytes(32).toString('hex');
    try {
      const ddl = await admin.query<{ ddl: string }>("SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', $1::text, $2::text) AS ddl", [user, password]);
      await admin.query(ddl.rows[0].ddl);
      await admin.query(`CREATE ROLE ${group}`);
      await admin.query(`GRANT ${group} TO ${user}`);
      await admin.query(`GRANT SELECT ON ALL TABLES IN SCHEMA public TO ${group}`);
      if (scenario !== 'read-write session') await admin.query(`ALTER ROLE ${user} SET default_transaction_read_only = on`);
      if (scenario === 'schema CREATE privilege') await admin.query(`GRANT CREATE ON SCHEMA public TO ${group}`);
      else if (scenario === 'one-table DELETE grant') await admin.query(`GRANT DELETE ON invoices TO ${group}`);
      else if (scenario === 'read-write session') await admin.query(`GRANT INSERT ON jobs TO ${group}`);
      else if (scenario === 'inherited one-column UPDATE grant') await admin.query(`GRANT UPDATE (subject) ON tickets TO ${group}`);
      else if (scenario === 'table ownership') {
        await admin.query(`CREATE TABLE ${group} (id integer)`);
        await admin.query(`ALTER TABLE ${group} OWNER TO ${group}`);
        await admin.query(`REVOKE ALL ON ${group} FROM ${group}`);
      }
      const db = new PostgresAdapter(fromURI(fixtureURI({ user, password })));
      try {
        if (scenario === 'custom read-only login') {
          await db.connect();
          assert.deepEqual(await db.execute({ operation: 'SELECT current_user AS login', parameters: [] }), [{ login: user }]);
          return;
        }
        await assert.rejects(db.connect(), { message: scenario === 'read-write session'
          ? 'PostgreSQL session must be read-only' : 'PostgreSQL role has effective write or DDL privileges in the exposed schema' });
      } finally {
        await db.close();
      }
    } finally {
      try {
        const exists = await admin.query('SELECT 1 FROM pg_roles WHERE rolname=$1', [group]);
        if (exists.rowCount) await admin.query(`DROP OWNED BY ${group}`);
        await admin.query(`DROP ROLE IF EXISTS ${group}, ${user}`);
      } finally { await admin.end(); }
    }
  });
}

test('live draft covers seed types, primary keys, foreign keys, indexes and sensitive fields', async t => {
  const db = new PostgresAdapter(connection);
  t.after(() => db.close());
  const tables = await db.introspect();
  assert.deepEqual(tables.map(row => row.name), ['customers', 'invoices', 'jobs', 'regions', 'technicians', 'tickets']);
  assert.ok(tables.every(table => table.primaryKey.join() === 'id'));
  const { draft, warnings } = buildDraft(tables);
  const jobs = draft.entities.jobs;
  assert.deepEqual(jobs.joins.jobs_customer_id_fkey, { entity: 'customers', local: 'customer_id', remote: 'id' });
  assert.deepEqual([jobs.fields.id.type, jobs.fields.due_date.type, jobs.fields.created_at.type, draft.entities.invoices.fields.amount.type],
    ['integer', 'date', 'timestamp', 'decimal']);
  assert.ok(jobs.fields.customer_id.filterable && jobs.fields.customer_id.sortable);
  assert.equal(jobs.fields.title.filterable, false);
  assert.equal(jobs.fields.title.sortable, false);
  assert.ok(warnings.some(w => w.includes('jobs.title excluded from filtering') && w.includes('scan')));
  for (const column of ['customers.email', 'customers.phone', 'customers.tax_id']) {
    assert.ok(warnings.includes(column + ' review: hide or mask?'));
  }
});

test('warns about a large analyzed table with no key or filter index', async () => {
  const admin = adminClient();
  await admin.connect();
  const name = 'test_introspect_' + randomBytes(8).toString('hex');
  const db = new PostgresAdapter(connection);
  try {
    await admin.query(`CREATE UNLOGGED TABLE ${name} AS SELECT i AS region_id FROM generate_series(1, 501000) i`);
    await admin.query(`GRANT SELECT ON ${name} TO ${pg.escapeIdentifier(connection.endpoint.user)}`);
    await admin.query(`ANALYZE ${name}`);
    const { warnings, draft } = buildDraft(await db.introspect());
    assert.ok(warnings.includes(name + ' omitted: no primary key'));
    assert.ok(warnings.includes(name + ' exceeds 500,000 estimated rows; review unindexed filter candidates: region_id'));
    assert.ok(!Object.hasOwn(draft.entities, name));
  } finally {
    await db.close();
    try { await admin.query(`DROP TABLE IF EXISTS ${name}`); } finally { await admin.end(); }
  }
});

test('CLI protects existing files and the generated seed draft passes full config validation', t => {
  const dir = mkdtempSync(join(tmpdir(), 'dbc-introspect-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync('config', dir, { recursive: true });
  const path = join(dir, 'entities.json');
  const before = readFileSync(path);
  const args = ['--import', 'tsx', 'src/cli/introspect.ts', path];
  const options = { env: { ...process.env, DBC_CONFIG_DIR: dir }, encoding: 'utf8' as const };
  const denied = spawnSync(process.execPath, args, options);
  assert.equal(denied.status, 1);
  assert.match(denied.stderr, /pass --force/);
  assert.deepEqual(readFileSync(path), before);
  const written = execFileSync(process.execPath, [...args, '--force'], { ...options, stdio: 'pipe' });
  assert.match(written, /Wrote draft with 6 entities/);
  const config = loadConfig(dir);
  assert.equal(config.entities.entities.job.table, 'jobs');
  assert.equal(config.entities.entities.customer.fields.phone.masked, 'last4');
});
