import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import pg from 'pg';
import { loadConfig } from '../../src/config/loader.js';
import { PostgresAdapter } from '../../src/adapters/postgres/adapter.js';
import { CursorSigner } from '../../src/query/cursor.js';
import { RecordQueries } from '../../src/query/records.js';
import type { BoundValue } from '../../src/query/plan.js';
import type { AccessContext } from '../../src/access/context.js';
import { unrestricted } from '../support/unrestricted.js';

const config = loadConfig();
const reader = new pg.Client({ host: '127.0.0.1', database: 'fieldops', port: 5432,
  user: config.connection.endpoint.user, password: config.connection.endpoint.password });
const admin = new pg.Client({ host: '127.0.0.1', database: 'fieldops', port: 5432,
  user: 'postgres', password: process.env.POSTGRES_ADMIN_PASSWORD });
const view = 'pagination_' + randomBytes(8).toString('hex');
const statements: { sql: string; args: readonly BoundValue[] }[] = [];
const db = new PostgresAdapter(config.connection, (sql, args) => statements.push({ sql, args }));
const signer = new CursorSigner();
const queries = new RecordQueries(config, db, signer);
const full = unrestricted(config, 'alice');
const restricted: AccessContext = { ...full, role: 'regional', allowedEntities: ['customer'],
  rowFilters: { customer: [{ field: 'region_id', equals: 1 }] }, hiddenFields: { customer: ['region_id','email'] },
  maskedFields: { customer: { phone: 'last4' } } };
let probe: RecordQueries;
let probeContext: AccessContext;

before(async () => {
  await reader.connect();
  await admin.connect();
  await admin.query('CREATE VIEW ' + view + ' AS SELECT id, customer_id, CASE WHEN id % 3 = 0 THEN NULL ELSE job_id END AS job_id,' +
    " region_id, amount, status, issued_at, due_at, (id % 2 = 0) AS active, timestamptz '2024-01-01 00:00Z' + id * interval '1 microsecond' AS stamp FROM invoices");
  await admin.query('GRANT SELECT ON ' + view + ' TO ' + pg.escapeIdentifier(config.connection.endpoint.user));
  const dir = mkdtempSync(join(tmpdir(), 'record-config-'));
  try {
    cpSync('config', dir, { recursive: true });
    const invoice = config.entities.entities.invoice;
    const entity = { ...invoice, table: view, fields: { ...invoice.fields,
      active: { type: 'boolean', filterable: true, sortable: true },
      stamp: { type: 'timestamp', filterable: true, sortable: true } } };
    writeFileSync(join(dir, 'entities.json'), JSON.stringify({ entities: { ...config.entities.entities, invoice: entity } }));
    const validated = loadConfig(dir);
    probe = new RecordQueries(validated, db, signer);
    probeContext = unrestricted(validated, 'alice');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
after(async () => {
  try { await admin.query('DROP VIEW IF EXISTS ' + view); }
  finally { await Promise.all([db.close(), admin.end(), reader.end()]); }
});

const compareCases = [
  ['eq', 'status', 'open', 'status = $1', ['open']],
  ['ne', 'id', '1', 'id <> $1', [1]],
  ['gt', 'id', '295', 'id > $1', [295]],
  ['gte', 'id', 295, 'id >= $1', [295]],
  ['lt', 'id', 7, 'id < $1', [7]],
  ['lte', 'id', 7, 'id <= $1', [7]],
  ['in', 'id', ['2', 5, 8], 'id = ANY($1::integer[])', [[2,5,8]]],
  ['contains', 'title', 'HVaC', 'strpos(lower(title), lower($1)) > 0', ['HVaC']],
  ['between', 'id', ['12','21'], 'id >= $1 AND id <= $2', [12,21]],
  ['is_null', 'technician_id', false, 'technician_id IS NOT NULL', []],
] as const;
for (const [op, field, value, where, values] of compareCases) {
  test('operator ' + op + ' matches independent PostgreSQL results', async () => {
    const expected = await reader.query('SELECT id FROM jobs WHERE ' + where + ' ORDER BY id', [...values]);
    const actual: unknown[] = [];
    let cursor: string | null = null;
    do {
      const result = await queries.searchRecords(full, { entity: 'job', filters: [{ field, op, value }], limit: 100, cursor }, ['id']);
      actual.push(...result.rows);
      cursor = result.next_cursor;
    } while (cursor);
    assert.deepEqual(actual, expected.rows);
  });
}

for (const limit of [25, 100, 7]) {
  for (const direction of ['asc','desc'] as const) {
    test('600 invoices in exact order at page size ' + limit + ' ' + direction, async () => {
      for (const field of ['amount', 'status', 'job_id', 'stamp']) {
        const nullable = field === 'job_id' || field === 'stamp';
        const service = nullable ? probe : queries;
        const ctx = nullable ? probeContext : full;
        const relation = nullable ? view : 'invoices';
        const expected = await reader.query('SELECT id FROM ' + relation + ' ORDER BY ' + field + ' ' + direction +
          ' NULLS LAST, id ' + direction);
        assert.equal(expected.rows.length, 600);
        const actual = [];
        let cursor: string | null = null;
        do {
          const result = await service.searchRecords(ctx, { entity: 'invoice', sort: [{ field, direction }], limit, cursor }, ['id']);
          assert.equal(result.row_count, result.rows.length);
          assert.equal(result.truncated, result.next_cursor !== null);
          if (result.truncated) assert.equal(result.row_count, limit);
          actual.push(...result.rows);
          assert.ok(actual.length <= 600);
          cursor = result.next_cursor;
        } while (cursor);
        assert.deepEqual(actual, expected.rows);
      }
    });
  }
}

test('mixed direction sort crosses NULL boundaries with a final primary key', async () => {
  const sort = [{field:'region_id', direction:'desc'}, {field:'job_id', direction:'asc'}, {field:'id', direction:'desc'}];
  const expected = await reader.query('SELECT id FROM ' + view + ' ORDER BY region_id DESC, job_id ASC NULLS LAST, id DESC');
  const actual = [];
  let cursor: string | null = null;
  do {
    const page = await probe.searchRecords(probeContext, { entity: 'invoice', sort, limit: 7, cursor }, ['id']);
    actual.push(...page.rows);
    assert.ok(actual.length <= 600);
    cursor = page.next_cursor;
  } while (cursor);
  assert.deepEqual(actual, expected.rows);
});

test('is_null finds real NULL values and masked keys cannot drive caller predicates', async () => {
  const result = await probe.searchRecords(probeContext, {entity:'invoice', filters:[{field:'job_id',op:'is_null'}]}, ['id']);
  const expected = await reader.query('SELECT id FROM '+view+' WHERE job_id IS NULL ORDER BY id LIMIT 25');
  assert.deepEqual(result.rows, expected.rows);
  assert.equal(result.truncated, true);
  const context = {...full, maskedFields:{ invoice:{ status:'redact' as const } }};
  const record = await queries.getRecord(context, {entity:'invoice',id:1}, ['status']);
  assert.deepEqual(record.record, {status:'[redacted]'});
  const count = statements.length;
  await assert.rejects(queries.searchRecords(context,{entity:'invoice',filters:[{field:'status',op:'eq',value:'paid'}]}), /Masked field/);
  await assert.rejects(queries.searchRecords(context,{entity:'invoice',sort:[{field:'status',direction:'desc'}]}), /Masked field/);
  assert.equal(statements.length,count);
});

test('lookahead distinguishes one fewer, exactly the limit and one extra', async () => {
  for (const n of [6,7,8]) {
    const page = await queries.searchRecords(full, { entity:'invoice', limit:7, filters:[{field:'id', op:'lte', value:n}] });
    assert.equal(page.row_count, Math.min(n, 7));
    assert.equal(page.truncated, n > 7);
    assert.equal(Boolean(page.next_cursor), n > 7);
    assert.ok(page.rows.every(r => !Object.hasOwn(r, '$cursor')));
  }
  assert.equal((await queries.searchRecords(full, {entity:'invoice'})).row_count, 25);
  assert.equal((await queries.searchRecords(full, {entity:'invoice',limit:1000})).row_count, 100);
});

test('cursor rejects tampering, changed identity, entity, filters, sort, policy and expiry', async () => {
  const request = { entity:'job', limit:7, filters:[{field:'region_id',op:'eq',value:1}] };
  const { next_cursor: token } = await queries.searchRecords(full, request);
  assert.ok(token);
  const [body] = token.split('.');
  const decoded = JSON.parse(Buffer.from(body,'base64url').toString());
  assert.ok(Math.abs(decoded.expires - Date.now() - 86400000) < 5000);
  decoded.expires = Date.now() - 1;
  const expired = Buffer.from(JSON.stringify(decoded)).toString('base64url');
  const mac = createHmac('sha256', process.env.DBC_CURSOR_SECRET!).update(expired).digest('base64url');
  const variants = [
    [full, {...request, cursor: token.slice(0,-1) + (token.endsWith('A') ? 'B' : 'A')}],
    [{...full, callerId:'bob'}, {...request, cursor:token}],
    [full, {...request, entity:'invoice', cursor:token}],
    [full, {...request, filters:[{field:'region_id',op:'eq',value:2}], cursor:token}],
    [full, {...request, sort:[{field:'id',direction:'desc'}], cursor:token}],
    [{...full, rowFilters:{ job:[{field:'region_id',equals:2}] }}, {...request, cursor:token}],
    [full, {...request, cursor:expired + '.' + mac}],
  ] as const;
  const count = statements.length;
  for (const [ctx, req] of variants) await assert.rejects(queries.searchRecords(ctx, req), { message:'Invalid cursor' });
  assert.equal(statements.length, count);
});

test('search and lookup enforce hand-built scope, projection and masking in executed SQL', async () => {
  const page = await queries.searchRecords(restricted, { entity:'customer', filters:[{field:'id',op:'gte',value:1}] });
  const expected = await reader.query("SELECT id, right(phone,4) AS suffix FROM customers WHERE region_id=1 ORDER BY id");
  assert.deepEqual(page.rows.map(r => [r.id,r.phone]), expected.rows.map(r => [r.id,'****'+r.suffix]));
  assert.deepEqual(page.columns.find(c => c.name==='phone'), {name:'phone',type:'string',masked:true});
  const observed = statements.at(-1)!;
  assert.match(observed.sql, /WHERE "region_id" IS NOT DISTINCT FROM \$1 AND "id" >= \$2/);
  assert.match(observed.sql, /right\("phone"::text, 4\)/);
  assert.deepEqual(observed.args,[1,1,26]);
  const projection = observed.sql.split(' FROM ')[0];
  assert.doesNotMatch(projection, /email|region_id|tax_id/);
  const existing = await queries.getRecord(restricted,{entity:'customer',id:'1'});
  assert.deepEqual(existing.record,page.rows[0]);
  assert.match(statements.at(-1)!.sql, /WHERE "region_id" IS NOT DISTINCT FROM \$1 AND "id" = \$2/);
  for (const id of [2,99999]) await assert.rejects(queries.getRecord(restricted,{entity:'customer',id}), {message:'Record not found'});
  const count = statements.length;
  await assert.rejects(queries.getRecord(restricted,{entity:'job',id:1}), /unavailable entity/);
  await assert.rejects(queries.getRecord(restricted,{entity:'customer',id:1},['email']), /hidden field/);
  await assert.rejects(queries.searchRecords(restricted,{entity:'customer'},['region_id']), /hidden field/);
  await assert.rejects(queries.searchRecords(restricted,{entity:'customer',filters:[{field:'region_id',op:'eq',value:1}]}), /hidden field/);
  await assert.rejects(queries.searchRecords(restricted,{entity:'customer',sort:[{field:'region_id',direction:'asc'}]}), /hidden field/);
  assert.equal(statements.length,count);
});

test('all configured value types are checked before execution', async () => {
  const valid = [
    ['id','2'], ['amount','0.00'], ['issued_at','2024-02-29'], ['active','true'],
    ['stamp','2024-01-01T00:00:00.000002Z'], ['status','paid'],
  ] as const;
  for (const [field,value] of valid) {
    const actual = await probe.searchRecords(probeContext, {entity:'invoice',filters:[{field,op:'eq',value}],limit:20}, ['id']);
    const expected = await reader.query('SELECT id FROM '+view+' WHERE '+field+'=$1 ORDER BY id LIMIT 20',[value]);
    assert.deepEqual(actual.rows, expected.rows);
  }
  const invalid = [
    ['id','1.5'],['id',[]],['amount','Infinity'],['amount',true],['active','yes'],['issued_at','2025-02-29'],
    ['stamp','2024-01-01T26:00:01Z'],['status','other'],
  ];
  const count = statements.length;
  for (const [field,value] of invalid) {
    await assert.rejects(probe.searchRecords(probeContext,{entity:'invoice',filters:[{field,op:'eq',value}]}), /Invalid value/);
  }
  for (const filters of [[], [{field:'id',op:'other',value:1}], [{field:'id',op:'in',value:[]}],
    [{field:'id',op:'in',value:Array(51).fill(1)}], [{field:'id',op:'between',value:[1]}]]) {
    await assert.rejects(probe.searchRecords(probeContext,{entity:'invoice',filters}), /Invalid/);
  }
  await assert.rejects(queries.searchRecords(full,{entity:'customer', filters:[{field:'email',op:'eq',value:'a'}]}), /not filterable/);
  await assert.rejects(queries.searchRecords(full,{entity:'job',sort:[{field:'title',direction:'asc'}]}), /not sortable/);
  assert.equal(statements.length,count);
});

test('hostile values retain identical SQL and hostile identifiers never reach PostgreSQL', async () => {
  const inputs = ["'", '"', ';', '--', '/*', '*/', "''", 'UNION', 'UNION SELECT', 'SELECT;', '; SELECT;',
    'x; SELECT; --', 'ORDER BY', 'NULLS LAST', '$1', ':name', '$$text$$', '1=1', '0 OR 0', 'ＣＯＭＭＥＮＴ',
    'a\u200Db', '\u202Eselect', '％', '；', '%', '_', '!', '%_!', '\\', "'; /*", '\0', 'q'.repeat(10000)];
  assert.ok(inputs.length >= 25);
  for (const op of ['eq','contains']) {
    await queries.searchRecords(full,{entity:'job',filters:[{field:'title',op,value:'baseline'}]});
    const baseline = statements.at(-1)!.sql;
    for (const value of inputs) {
      const count = statements.length;
      const result = queries.searchRecords(full,{entity:'job',filters:[{field:'title',op,value}]});
      if (value.includes('\0') || value.length > 200) {
        await assert.rejects(result, /Invalid value/);
        assert.equal(statements.length,count);
      } else {
        const page = await result;
        const seen = statements.at(-1)!;
        assert.equal(seen.sql,baseline);
        assert.equal(seen.args[0],op==='contains' ? '%'+value.replace(/[!%_]/g,'!$&')+'%' : value);
        const reference = op==='contains' ? 'strpos(lower(title),lower($1)) > 0' : 'title = $1';
        const expected = await reader.query('SELECT id FROM jobs WHERE '+reference+' ORDER BY id LIMIT 25',[value]);
        assert.deepEqual(page.rows.map(r => r.id),expected.rows.map(r => r.id));
      }
      const executed = statements.length;
      await assert.rejects(queries.searchRecords(full,{entity:value}), /unavailable entity/);
      await assert.rejects(queries.searchRecords(full,{entity:'job',sort:[{field:value,direction:'asc'}]}), /hidden field/);
      await assert.rejects(queries.searchRecords(full,{entity:'job',filters:[{field:value,op:'eq',value:'1'}]}), /hidden field/);
      assert.equal(statements.length,executed);
    }
  }
});
