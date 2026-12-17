import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import pg from 'pg';
import { loadConnection } from '../../src/config/loader.js';

// This suite always targets the local Compose fixture.
const { endpoint } = loadConnection();
const client = new pg.Client({
  host: '127.0.0.1',
  port: 5432,
  database: 'fieldops',
  user: endpoint.user,
  password: endpoint.password,
  connectionTimeoutMillis: 5000,
});

before(() => client.connect());
after(() => client.end());

test('connector session has the expected identity and database limits', async () => {
  const { rows } = await client.query(`
    SELECT current_user AS login,
           current_setting('statement_timeout') AS timeout,
           current_setting('default_transaction_read_only') AS read_only
  `);
  assert.deepEqual(rows, [{ login: 'connector_ro', timeout: '5s', read_only: 'on' }]);
});

test('connector can read jobs and has no INSERT or DELETE grant', async () => {
  const { rows } = await client.query(`
    SELECT EXISTS (SELECT 1 FROM jobs) AS seeded,
           has_table_privilege(current_user, 'jobs', 'INSERT') AS can_insert,
           has_table_privilege(current_user, 'jobs', 'DELETE') AS can_delete
  `);
  assert.deepEqual(rows, [{ seeded: true, can_insert: false, can_delete: false }]);
});

for (const [operation, sql] of [
  ['DELETE', 'DELETE FROM jobs WHERE false'],
  ['INSERT', 'INSERT INTO jobs SELECT * FROM jobs WHERE false'],
]) {
  test(`PostgreSQL rejects ${operation} in the connector session`, async () => {
    await assert.rejects(client.query(sql), { code: '25006' });
  });
}
