import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import pg from 'pg';
import { loadConfig } from '../../src/config/loader.js';
import { PostgresAdapter } from '../../src/adapters/postgres/adapter.js';
import { RecordQueries } from '../../src/query/records.js';
import { CursorSigner } from '../../src/query/cursor.js';
import type { AccessContext } from '../../src/access/context.js';
import type { BoundValue } from '../../src/query/plan.js';
import { unrestricted } from '../support/unrestricted.js';

const cfg = loadConfig();
const direct = new pg.Client({ host: '127.0.0.1', port: 5432, database: 'fieldops',
  user: cfg.connection.endpoint.user, password: cfg.connection.endpoint.password });
const calls: { sql: string; args: readonly BoundValue[] }[] = [];
const db = new PostgresAdapter(cfg.connection, (sql, args) => calls.push({ sql, args }));
const signer = new CursorSigner();
const service = new RecordQueries(cfg, db, signer);
const all = unrestricted(cfg, 'analyst');
before(() => direct.connect());
after(async () => { await Promise.all([db.close(), direct.end()]); });

const cases = [
  ['open tickets per technician', 'ticket', ['technician_id'], {op:'count'}, [{field:'status',op:'eq',value:'open'}],
    "SELECT technician_id, count(*)::int AS result FROM tickets WHERE status='open' GROUP BY 1 ORDER BY 1 NULLS LAST"],
  ['invoice sum by status', 'invoice', ['status'], {op:'sum',field:'amount'}, undefined,
    'SELECT status, sum(amount)::text AS result FROM invoices GROUP BY 1 ORDER BY 1'],
  ['invoice average by status', 'invoice', ['status'], {op:'avg',field:'amount'}, undefined,
    'SELECT status, avg(amount)::text AS result FROM invoices GROUP BY 1 ORDER BY 1'],
  ['jobs by region and status', 'job', ['region_id','status'], {op:'count',field:'id'}, undefined,
    'SELECT region_id, status, count(id)::int AS result FROM jobs GROUP BY 1,2 ORDER BY 1,2'],
  ['minimum due date', 'job', [], {op:'min',field:'due_date'}, undefined,
    'SELECT min(due_date) AS result FROM jobs'],
  ['maximum due date', 'job', [], {op:'max',field:'due_date'}, [{field:'status',op:'in',value:['done','open']}],
    "SELECT max(due_date) AS result FROM jobs WHERE status IN ('open','done')"],
  ['filtered numeric maximum', 'invoice', ['status'], {op:'max',field:'amount'}, [{field:'amount',op:'between',value:['300.00','1200.00']}],
    'SELECT status, max(amount) AS result FROM invoices WHERE amount>=300 AND amount<=1200 GROUP BY 1 ORDER BY 1'],
  ['minimum timestamp', 'ticket', [], {op:'min',field:'opened_at'}, undefined,
    'SELECT min(opened_at) AS result FROM tickets'],
] as const;
for (const [label,entity,group_by,metric,filters,reference] of cases) {
  test('aggregate matches independent query: ' + label, async () => {
    const actual = await service.aggregate(all,{entity,group_by,metric,filters});
    const expected = (await direct.query(reference)).rows.map(({result,...group}) => ({group,value:result}));
    assert.deepEqual(actual,{groups:expected,group_count:expected.length,truncated:false});
    if (metric.op === 'sum' || metric.op === 'avg') assert.ok(actual.groups.every(g => typeof g.value === 'string'));
  });
}

test('aggregate combines region scope with filters and bounds ordered groups', async () => {
  const local = new RecordQueries({...cfg,limits:{...cfg.limits,default_rows:1,max_rows:2}},db,signer);
  const context = {...all,rowFilters:{job:[{field:'region_id',equals:2}]}};
  const result = await local.aggregate(context,{entity:'job',group_by:['status','customer_id'],metric:{op:'count'},
    filters:[{field:'id',op:'gte',value:20}]});
  const expected = (await direct.query('SELECT status,customer_id,count(*)::int AS n FROM jobs WHERE region_id=2 AND id>=20 GROUP BY 1,2 ORDER BY 1,2')).rows;
  assert.ok(expected.length>2);
  assert.deepEqual(result,{groups:expected.slice(0,2).map(({n,...group})=>({group,value:n})),group_count:2,truncated:true});
  assert.deepEqual(calls.at(-1)!.args,[2,20,3]);
});

test('invalid aggregate fields, types and group widths never reach the driver', async () => {
  const context: AccessContext = {...all,hiddenFields:{invoice:['region_id']},maskedFields:{invoice:{amount:'redact'}}};
  const base = {entity:'invoice',group_by:[],metric:{op:'count'}};
  const before = calls.length;
  for (const field of ['region_id','amount']) {
    for (const patch of [{group_by:[field]}, {metric:{op:'count',field}}, {filters:[{field,op:'eq',value:1}]}]) {
      await assert.rejects(service.aggregate(context,{...base,...patch}), /hidden field|Masked field/);
    }
  }
  for (const op of ['avg','sum','min','max']) {
    await assert.rejects(service.aggregate(all,{...base,metric:{op,field:'status'}}), /requires a numeric/);
  }
  for (const group_by of [['status','id','amount'], ['status','status']]) {
    await assert.rejects(service.aggregate(all,{...base,group_by}), /Invalid aggregate|Duplicate group/);
  }
  assert.equal(calls.length,before);
});

test('related collections enforce independent target scope, projection and per-join cap', async () => {
  const ctx: AccessContext = {...all,allowedEntities:['customer','invoice','job'],rowFilters:{
    customer:[{field:'region_id',equals:2}],invoice:[{field:'region_id',equals:2}],job:[{field:'region_id',equals:1}],
  },hiddenFields:{invoice:['customer_id','region_id']},maskedFields:{invoice:{amount:'redact'}}};
  const start = calls.length;
  const result = await service.getRecord(ctx,{entity:'customer',id:2},['name']);
  assert.deepEqual(Object.keys(result.record),['name']);
  assert.deepEqual(Object.keys(result.related).sort(), ['invoices','jobs']);
  assert.deepEqual(result.related.jobs,{rows:[],truncated:false});
  const expected = await direct.query('SELECT id FROM invoices WHERE customer_id=2 AND region_id=2 ORDER BY id');
  assert.ok(expected.rows.length>10);
  const invoices = result.related.invoices;
  assert.deepEqual(invoices.rows.map(row=>row.id),expected.rows.slice(0,10).map(row=>row.id));
  assert.equal(invoices.truncated,true);
  assert.ok(invoices.rows.every(r=>r.amount==='[redacted]' && !('customer_id' in r) && !('region_id' in r) && !('$cursor' in r)));
  assert.equal(calls.length-start,3);
  assert.deepEqual(calls.at(-1)!.args,[2,2,2,11]);
  for (const id of [1,99999]) {
    const n=calls.length;
    await assert.rejects(service.getRecord(ctx,{entity:'customer',id}), {message:'Record not found'});
    assert.equal(calls.length,n+1);
  }
});

test('forward join uses the configured foreign key even outside the parent projection', async () => {
  const ctx = {...all,allowedEntities:['job','customer'],hiddenFields:{job:['customer_id']}};
  const result = await service.getRecord(ctx,{entity:'job',id:1},['title']);
  const expected = await direct.query('SELECT c.id FROM jobs j JOIN customers c ON j.customer_id=c.id WHERE j.id=1');
  assert.deepEqual(Object.keys(result.related),['customer']);
  assert.deepEqual(result.related.customer.rows.map(r=>r.id),expected.rows.map(r=>r.id));
  assert.equal(result.related.customer.truncated,false);
});

test('hostile inputs across three read paths preserve SQL shape or fail before execution', async () => {
  const strings = ["'", '"', ';', '--', '/*', '*/', "''", 'UNION','UNION SELECT','SELECT;', '; SELECT;', 'GROUP BY',
    'ORDER BY','NULLS LAST', '$1', ':name', '$$text$$', '1=1', '0 OR 0', 'ＣＯＭＭＥＮＴ','a\u200Db','\u202Eselect',
    '％','；','%','_','!','%_!', '\\',"'; /*",'\0','q'.repeat(10000),'constructor','__proto__','prototype',
    '’','“','＇','COUNT(*)','SUM(amount)','field.name','status DESC','--\n','[]','{}','null'];
  const objects: unknown[] = [null,true,[],['x'], {op:'eq'}, {$gt:0}, JSON.parse('{"__proto__":1}'), {constructor:'x'}];
  const values = [...strings,...objects];
  assert.ok(values.length>=40);
  const one = {...all,allowedEntities:['job']};
  const search = (value:unknown) => service.searchRecords(one,{entity:'job',filters:[{field:'title',op:'eq',value}]});
  const aggregate = (value:unknown) => service.aggregate(one,{entity:'job',group_by:[],metric:{op:'count'},filters:[{field:'title',op:'eq',value}]});
  const get = (id:unknown) => service.getRecord(one,{entity:'job',id});
  for (const invoke of [search,aggregate]) {
    await invoke('reference');
    const sql=calls.at(-1)!.sql;
    for (const value of values) {
      const n=calls.length;
      if (typeof value==='string' && !value.includes('\0') && value.length<=200) {
        await invoke(value);
        assert.equal(calls.at(-1)!.sql,sql);
        assert.equal(calls.at(-1)!.args[0],value);
      } else {
        await assert.rejects(invoke(value),/Invalid/);
        assert.equal(calls.length,n);
      }
    }
  }
  await get('1');
  const getSql=calls.at(-1)!.sql;
  await get(2);
  assert.equal(calls.at(-1)!.sql,getSql);
  const n=calls.length;
  const base={entity:'job',group_by:[],metric:{op:'count'}};
  for (const value of values) {
    await assert.rejects(get(value), /Invalid/);
    for (const patch of [{entity:value},{group_by:[value]},{metric:{op:value}},{metric:{op:'count',field:value}},
      {filters:[{field:value,op:'eq',value:1}]}]) {
      await assert.rejects(service.aggregate(one,{...base,...patch}), /Invalid|unavailable|hidden/);
    }
    await assert.rejects(service.getRecord(one,{entity:value,id:1}), /Invalid|unavailable/);
  }
  for (const key of ['__proto__','constructor']) {
    const extra=JSON.parse('{"'+key+'":{}}');
    await assert.rejects(service.searchRecords(one,{entity:'job',...extra}), /Invalid request key/);
    await assert.rejects(service.aggregate(one,{...base,...extra}), /Invalid request key/);
    await assert.rejects(service.getRecord(one,{entity:'job',id:1,...extra}), /Invalid request key/);
  }
  assert.equal(calls.length,n);
});
