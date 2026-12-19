import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { devEmail } from '../../src/access/dev-identity.js';
import { resolveAccess } from '../../src/access/resolver.js';
import { PostgresAdapter } from '../../src/adapters/postgres/adapter.js';
import { loadConfig } from '../../src/config/loader.js';
import { reportsSchema } from '../../src/config/schemas.js';
import { ReportQueries } from '../../src/query/reports.js';

const config = loadConfig();
function identity(user: string) {
  return resolveAccess(config, devEmail({ DBC_DEV_USER_EMAIL: user + '@fieldops.example' }));
}
const admin = identity('admin');
const west = identity('ops.west');
const seen: { sql: string; values: readonly unknown[] }[] = [];
const db = new PostgresAdapter(config.connection, (sql, values) => seen.push({ sql, values }));
let reports: ReportQueries;
before(async () => { reports = await ReportQueries.create(config, db); });
after(() => db.close());
function fixture(name: string) {
  const file = new URL('../fixtures/reports/' + name + '.json', import.meta.url);
  return { ...config, reports: reportsSchema.parse(JSON.parse(readFileSync(file, 'utf8'))) };
}

test('shipped reports match independent reads, including both region-scoped reports', async () => {
  for (const [ctx, region] of [[admin, null], [west, 2]] as const) {
    const expected = await db.execute({ operation: `SELECT j.id,
      (SELECT name FROM customers WHERE id=j.customer_id AND ($1::int IS NULL OR region_id=$1)) AS customer,
      title,status,due_date,current_date-due_date AS days_overdue FROM jobs j
      WHERE status NOT IN ('done','cancelled') AND due_date < current_date AND ($1::int IS NULL OR region_id=$1)
      ORDER BY due_date,id LIMIT $2`, parameters: [region, config.limits.max_rows] });
    assert.ok(expected.length);
    const jobs = await reports.run_report(ctx, 'overdue_jobs', {});
    assert.deepEqual(jobs.rows, expected);
    assert.deepEqual(jobs.columns, Object.keys(expected[0]));
    const tickets = await db.execute({ operation: `SELECT name AS technician,
      (SELECT count(*) FROM tickets WHERE technician_id=t.id AND status='open' AND opened_at >= DATE '2000-01-01'
        AND ($1::int IS NULL OR region_id=$1)) AS open_tickets
      FROM technicians t WHERE ($1::int IS NULL OR region_id=$1)`, parameters: [region] });
    const expectedTickets = tickets.filter(t => Number(t.open_tickets) > 0)
      .sort((a,b) => Number(b.open_tickets) - Number(a.open_tickets) || String(a.technician).localeCompare(String(b.technician)));
    assert.ok(expectedTickets.length);
    assert.deepEqual((await reports.run_report(ctx, 'open_tickets_per_technician', { since: '2000-01-01' })).rows, expectedTickets);
  }
  const expected = await db.execute({ operation: `SELECT id,(SELECT name FROM customers WHERE id=i.customer_id) AS customer,
    amount,status,issued_at,due_at FROM invoices i WHERE status <> 'paid' AND amount > 5000
    ORDER BY issued_at DESC,id LIMIT $1`, parameters: [config.limits.max_rows] });
  assert.ok(expected.length);
  const invoices = await reports.run_report(identity('finance'), 'unpaid_invoices_over', { min_amount: 5000 });
  assert.deepEqual(invoices.rows, expected);
});

test('denied and unknown reports have the same error, before parameter checks or SQL', async () => {
  const count = seen.length;
  for (const id of ['unpaid_invoices_over', 'unknown', 'constructor']) {
    await assert.rejects(reports.run_report(west, id, {}), { name: 'Error', message: 'Unknown report' });
  }
  assert.equal(seen.length, count);
});

test('typed parameters reject invalid inputs before database execution', async () => {
  const count = seen.length;
  for (const params of [{}, { min_amount: 0, other: true }, { min_amount: '1' }, { min_amount: -1 }, { min_amount: null }]) {
    await assert.rejects(reports.run_report(admin, 'unpaid_invoices_over', params), /parameter/);
  }
  for (const params of [{ customer_name: 'x'.repeat(101) }, { row_limit: 1 }, { user_region_id: 2 }]) {
    await assert.rejects(reports.run_report(admin, 'overdue_jobs', params), /parameter/);
  }
  await assert.rejects(reports.run_report(admin, 'open_tickets_per_technician', { since: '2025-02-29' }), /date/);
  assert.equal(seen.length, count);
});

test('reports use the configured row ceiling and a bound lookahead', async () => {
  const low = await ReportQueries.create({ ...config, limits: { ...config.limits, max_rows: 2, default_rows: 2 } }, db);
  const page = await low.run_report(admin, 'overdue_jobs', {});
  assert.equal(page.truncated, true);
  assert.equal(page.row_count, 2);
  assert.equal(page.rows.length, 2);
  assert.deepEqual(seen.at(-1)?.values, [null, null, 3]);
  const empty = await low.run_report(admin, 'overdue_jobs', { customer_name: 'no such customer' });
  assert.equal(empty.truncated, false);
  assert.equal(empty.row_count, 0);
  assert.deepEqual(empty.columns, page.columns);
});

for (const [id, reason] of Object.entries({ delete: 'SELECT or WITH', multiple: 'forbidden SQL token',
  unexposed: 'planned tables', missing_region: ':user_region_id', hidden: 'restricted output', masked: 'restricted output',
  code_word: 'forbidden SQL token DELETE', invalid_sql: 'PostgreSQL read failed' })) {
  test('startup rejects report ' + id, async () => {
    await assert.rejects(ReportQueries.create(fixture(id), db), new RegExp('Invalid report ' + id + ': .*' + reason));
  });
}

test('quoted tokens and SQL comments are accepted', async () => {
  const queries = await ReportQueries.create(fixture('literal'), db);
  assert.deepEqual((await queries.run_report(admin, 'literal', {})).rows, [{ label: 'DROP; DELETE' }]);
});

test('report arguments round-trip as data with identical observed SQL', async () => {
  const queries = await ReportQueries.create(fixture('echo'), db);
  const texts = new Set<string>();
  for (const phrase of ["O'Reilly", ':other_param', '::int', "'; DROP TABLE jobs;--", 'v'.repeat(16384)]) {
    const start = seen.length;
    const result = await queries.run_report(admin, 'echo', { phrase });
    assert.deepEqual(result.rows, [{ echoed: phrase }]);
    assert.equal(seen.length, start + 1);
    assert.deepEqual(seen[start].values, [phrase, config.limits.max_rows + 1]);
    texts.add(seen[start].sql);
  }
  assert.equal(texts.size, 1);
});

test('report execution times out and the connection remains usable', async () => {
  const slow = fixture('timeout');
  const adapter = new PostgresAdapter({ ...config.connection, endpoint: config.connection.endpoint, statement_timeout_ms: 200 });
  try {
    const queries = await ReportQueries.create(slow, adapter);
    await assert.rejects(queries.run_report(admin, 'timeout', {}), /timed out/);
    assert.equal(await adapter.healthCheck(), true);
  } finally {
    await adapter.close();
  }
});
