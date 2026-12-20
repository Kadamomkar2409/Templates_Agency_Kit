import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AsyncLocalStorage } from 'node:async_hooks';
import { execFileSync } from 'node:child_process';
import { channel } from 'node:diagnostics_channel';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { NitroStackServer } from '@nitrostack/core';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport, getDefaultEnvironment } from '@modelcontextprotocol/sdk/client/stdio.js';
import { z } from 'zod';
import type { BoundValue } from '../../src/query/plan.js';
import { httpIdentity } from '../../src/access/http-identity.js';

type Args = Record<string, unknown>;
type Call = (user: string, tool: string, args: Args) => Promise<unknown>;
type Sample = { phase: string; tool: string; invoice: boolean; ms: number };
const samples: Sample[] = [];
const users = ['admin','finance','ops.east','ops.west','admin','finance','ops.east','ops.west','admin','finance'];
const names = ['search_records','aggregate','run_report','get_record','describe_entity','list_entities'];
const labels = new AsyncLocalStorage<string>();
const plans = new Map<string, { sql: string; parameters: readonly BoundValue[] }>();
const filter = (field: string, op: string, value: unknown) => ({ field, op, value });
const dateCutoff = '2000-01-01';
const clients = new Map<string, Client>();
const object = z.record(z.unknown());

async function phase(name: string, cycles: number, call: Call) {
  const lanes = users.map(async (user, lane) => {
    const invoices = user === 'admin' || user === 'finance';
    const entity = invoices ? 'invoice' : 'job';
    const region = user === 'ops.west' ? 2 : 1;
    async function request(tool: string, args: Args, plan?: string) {
      const start = performance.now();
      const result = await labels.run(plan ?? '', () => call(user,tool,args));
      samples.push({ phase:name, tool, invoice:args.entity === 'invoice' || args.report_id === 'unpaid_invoices_over',
        ms:performance.now() - start });
      return object.parse(result);
    }
    for (let cycle = 0; cycle < cycles; cycle++) {
      const firstArgs = { entity, limit:5, filters:invoices
        ? [filter('status','eq','unpaid'),filter('amount','between',[1000,9000])]
        : [filter('region_id','eq',region)],
        sort:[{field:invoices ? 'amount' : 'id',direction:'asc'}] };
      const first = await request('search_records',firstArgs,invoices ? 'amount search' : undefined);
      assert.ok(first.truncated && typeof first.next_cursor === 'string');
      const next = await request('search_records',{...firstArgs,cursor:first.next_cursor},invoices ? 'cursor page' : undefined);
      const ids = z.array(z.object({id:z.number()}));
      const joined = [...ids.parse(first.rows),...ids.parse(next.rows)];
      assert.equal(new Set(joined.map(r => r.id)).size,10);
      await request('search_records',{entity,filters:[filter('customer_id','eq',invoices ? 1 + (lane + cycle) % 50 : region)],limit:10});
      await request('search_records',{entity,filters:[filter('region_id','eq',region)],limit:25});
      await request('search_records',invoices
        ? {entity,filters:[filter('issued_at','gte',dateCutoff)],sort:[{field:'issued_at',direction:'desc'},{field:'id',direction:'asc'}],limit:10}
        : {entity,filters:[filter('status','eq','open')],limit:10},invoices ? 'issued date' : undefined);
      for (const [group, op] of [['status','sum'],['region_id','avg']]) {
        const result = await request('aggregate',{entity,group_by:[group],metric:invoices ? {op,field:'amount'} : {op:'count'}},
          invoices ? 'full ' + op : undefined);
        assert.ok(Number(result.group_count) > 0);
      }
      const report = await request('run_report',invoices
        ? {report_id:'unpaid_invoices_over',params:{min_amount:5000 + cycle}}
        : {report_id:'overdue_jobs',params:{}},invoices ? 'named report' : undefined);
      assert.ok(Array.isArray(report.rows));
      if (invoices) assert.equal(report.row_count,100);
      const id = invoices ? lane + cycle + 1 : region;
      const lookup = await request('get_record',{entity,id});
      assert.equal(object.parse(lookup.record).id,id);
      await request('describe_entity',{entity});
      await request('list_entities',{});
    }
  });
  const results = await Promise.allSettled(lanes);
  for (const result of results) if (result.status === 'rejected') throw result.reason;
}

function percentile(data: Sample[], p: number) {
  const ordered = data.map(s => s.ms).sort((a,b) => a-b);
  return ordered[Math.ceil(p * ordered.length) - 1];
}
function results() {
  console.log('Phase | Tool | Requests | p50 ms | p95 ms | p99 ms');
  const gates: number[] = [];
  for (const phase of ['direct','stdio','combined']) {
    const values = samples.filter(s => phase === 'combined' || s.phase === phase);
    for (const tool of [...names,'overall','invoice data']) {
      const data = values.filter(s => tool === 'overall' || (tool === 'invoice data' ? s.invoice && s.tool !== 'describe_entity' : s.tool === tool));
      assert.ok(data.length);
      console.log([phase,tool,data.length,...[.50,.95,.99].map(p => percentile(data,p).toFixed(2))].join(' | '));
      if (tool === 'overall' || tool === 'invoice data') gates.push(percentile(data,.95));
    }
  }
  return gates;
}

async function benchmark(folder: string) {
  const dir = join(folder,'config');
  cpSync(resolve('config'),dir,{recursive:true});
  const configFile = join(dir,'connection.json');
  const connection = JSON.parse(readFileSync(configFile,'utf8'));
  assert.equal(connection.database,'fieldops');
  const uri = new URL(process.env.DBC_DATABASE_URI ?? '');
  assert.equal(uri.username,'connector_ro');
  assert.equal(uri.pathname,'/fieldops');
  uri.pathname = '/fieldops_perf';
  writeFileSync(configFile,JSON.stringify({...connection,database:'fieldops_perf',read_replica:null}));
  const limitsFile = join(dir,'limits.json');
  const limits = JSON.parse(readFileSync(limitsFile,'utf8'));
  limits.rate_limit_per_user.requests = 1000;
  writeFileSync(limitsFile,JSON.stringify(limits));
  const shared = { DBC_CONFIG_DIR:dir, DBC_DATABASE_URI:uri.href, DBC_QUERY_LOG:join(folder,'perf.log') };
  Object.assign(process.env,shared,{MCP_TRANSPORT_TYPE:'http',DBC_DEV_USER_EMAIL:''});
  const { database } = await import('../../src/modules/connector/runtime.js');
  const server = new NitroStackServer({name:'benchmark',version:'1',protocolVersion:'2025-11-25'});
  try {
    const check = await database.readReport(`SELECT current_database() AS db, current_user AS login,
      (SELECT count(*) FROM invoices)::int AS invoices, (SELECT count(*) FROM jobs)::int AS jobs,
      (SELECT count(*) FROM customers)::int AS customers, (SELECT count(*) FROM tickets)::int AS tickets,
      (SELECT count(*) FROM technicians)::int AS technicians, (SELECT count(*) FROM regions)::int AS regions`,[]);
    assert.deepEqual(check.rows[0],{db:'fieldops_perf',login:'connector_ro',invoices:1000600,jobs:300,customers:50,tickets:250,technicians:8,regions:4});
    const { ConnectorModule } = await import('../../src/modules/connector/connector.module.js');
    server.module(ConnectorModule);
    const trace = channel('nitrostack.connector.postgres.query');
    const observe = (event: unknown) => {
      const label = labels.getStore();
      if (label && !plans.has(label)) plans.set(label,event as {sql:string;parameters:readonly BoundValue[]});
    };
    trace.subscribe(observe);
    try {
      await phase('direct',5,(user,tool,args) => httpIdentity.run(user + '@fieldops.example',
        () => server.getTool(tool)!.execute(args,server.createExecutionContext())));
    } finally {
      trace.unsubscribe(observe);
    }
    execFileSync(process.execPath,['node_modules/typescript/bin/tsc','-p','tsconfig.json','--outDir',folder]);
    for (const user of new Set(users)) {
      const client = new Client({name:'perf-client',version:'1'});
      clients.set(user,client);
      await client.connect(new StdioClientTransport({command:process.execPath,args:['--env-file=.env',join(folder,'index.js')],
        env:{...getDefaultEnvironment(),...shared,DBC_DEV_USER_EMAIL:user+'@fieldops.example',MCP_TRANSPORT_TYPE:'stdio',NODE_ENV:'development'},stderr:'ignore'}));
    }
    await phase('stdio',1,async (user,tool,args) => {
      const response = await clients.get(user)!.callTool({name:tool,arguments:args});
      assert.ok(!response.isError, 'stdio tool failed: ' + tool);
      const [block] = z.array(z.object({text:z.string()})).parse(response.content);
      return JSON.parse(block.text);
    });
    const gates = results();
    for (const [label,statement] of plans) {
      console.log('Plan: ' + label);
      const plan = await database.readReport('EXPLAIN (ANALYZE, BUFFERS) ' + statement.sql,statement.parameters);
      for (const r of plan.rows) {
        const text = String(r['QUERY PLAN']);
        if (/Scan|Aggregate|Sort |Execution Time:/.test(text)) console.log(text.trim());
      }
    }
    assert.ok(gates.every(p95 => p95 < 3000),'p95 must be below 3000 ms');
  } finally {
    await Promise.all([...clients.values()].map(client => client.close()));
    await server.stop();
    await database.close();
  }
}

test('ten concurrent callers on fieldops_perf', async () => {
  mkdirSync('dist',{recursive:true});
  const folder = mkdtempSync(join(resolve('dist'),'perf-'));
  try { await benchmark(folder); } finally { rmSync(folder,{recursive:true,force:true}); }
});
