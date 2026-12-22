import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, readFileSync, writeFileSync, cpSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { before, after, test } from 'node:test';
import { z } from 'zod';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport, getDefaultEnvironment } from '@modelcontextprotocol/sdk/client/stdio.js';

// Compile this checkout so npm test also exercises the shipped entry point on a clean clone.
const buildDir = resolve('dist');
mkdirSync(buildDir, {recursive:true});
const output = mkdtempSync(join(buildDir, 'test-discovery-'));
const entry = join(output, 'index.js');
before(() => {
  const result = spawnSync(process.execPath, ['node_modules/typescript/bin/tsc','-p','tsconfig.json','--outDir', output],
    {encoding:'utf8'});
  assert.equal(result.status, 0, result.stdout + result.stderr);
});
after(() => rmSync(output, {recursive:true, force:true}));

test('compiled server refuses a production dev identity', () => {
  const result = spawnSync(process.execPath, [entry], {env:{...process.env, NODE_ENV:'production',
    DBC_DEV_USER_EMAIL:'support@fieldops.example'}, timeout:10000, encoding:'utf8'});
  assert.equal(result.status, 1);
  assert.match(result.stderr, /DBC_DEV_USER_EMAIL is forbidden in production/);
});

test('compiled stdio discovery tools enforce the support identity', async () => {
  const client = new Client({name:'discovery-test',version:'1'});
  const transport = new StdioClientTransport({command:process.execPath, args:['--env-file=.env', entry],
    env:{...getDefaultEnvironment(), NODE_ENV:'development',DBC_DEV_USER_EMAIL:'support@fieldops.example',
      DBC_QUERY_LOG:join(output,'discovery.log')},
    stderr:'ignore'});
  try {
    await client.connect(transport);
    const tools = await client.listTools();
    for (const name of ['list_entities','describe_entity']) assert.ok(tools.tools.some(t => t.name === name));
    const response = await client.callTool({name:'list_entities',arguments:{}});
    assert.ok(!response.isError);
    const content = response.content as {type:string; text:string}[];
    assert.equal(content[0].type,'text');
    const { entities } = JSON.parse(content[0].text) as {entities:{name:string}[]};
    assert.deepEqual(entities.map(e=>e.name), ['customer','ticket']);
    const unavailable = await client.callTool({name:'describe_entity',arguments:{entity:'invoice'}});
    const unknown = await client.callTool({name:'describe_entity',arguments:{entity:'missing'}});
    assert.equal(unavailable.isError,true);
    assert.deepEqual(unavailable.content,unknown.content);
    assert.doesNotMatch(JSON.stringify(unknown.content), /node_modules|\.ts:\d|\.js:\d|SELECT |at file:/i);
  } finally {
    await client.close();
  }
});

const names = ['aggregate','describe_entity','get_record','list_entities','run_report','search_records'];
const queryArgs = z.object({ rows: z.array(z.record(z.unknown())), next_cursor: z.string().nullable(),
  columns: z.array(z.unknown()), truncated: z.boolean() });
const line = z.object({ timestamp: z.string().datetime(), user: z.string(), role: z.string(), tool: z.string(),
  entity: z.string().nullable().optional(), report_id: z.string().nullable().optional(), row_count: z.number().int().nonnegative(),
  duration_ms: z.number().int().nonnegative(), success: z.boolean(), error_code: z.string().nullable() }).strict();

async function withClient(identity: string, log: string, exercise: (client: Client) => Promise<void>, directory = resolve('config')) {
  const client = new Client({ name: 'connector-test', version: '1' });
  try {
    await client.connect(new StdioClientTransport({ command: process.execPath, args: ['--env-file=.env', entry],
      env: { ...getDefaultEnvironment(), NODE_ENV: 'development', DBC_DEV_USER_EMAIL: identity + '@fieldops.example',
        DBC_QUERY_LOG: log, DBC_CONFIG_DIR: directory }, stderr: 'ignore' }));
    await exercise(client);
  } finally {
    await client.close();
  }
}

async function invoke(client: Client, name: string, args: Record<string, unknown>, failure = false) {
  const response = await client.callTool({ name, arguments: args, _meta: { token: 'private-test-token' } });
  assert.equal(Boolean(response.isError), failure, JSON.stringify(response.content));
  const blocks = z.array(z.object({ text: z.string() })).parse(response.content);
  return blocks[0].text;
}

for (const identity of ['admin', 'ops.east', 'support']) {
  test('all six compiled tools, role boundaries and audit events for ' + identity, async () => {
    const log = join(output, identity + '.jsonl');
    const calls: string[] = [];
    await withClient(identity, log, async client => {
      const call = (name: string, args: Record<string, unknown>, failure = false) => {
        calls.push(name);
        return invoke(client, name, args, failure);
      };
      const tools = (await client.listTools()).tools;
      assert.deepEqual(tools.map(t => t.name).sort(), names);
      for (const tool of tools) {
        assert.match(tool.description ?? '', /no free-form SQL; use run_report for named reports/);
        assert.equal(tool.description?.includes('Filters support'), ['search_records','aggregate'].includes(tool.name));
      }
      assert.deepEqual((await client.listResources()).resources.map(r => r.uri).sort(),
        ['ui://widget/next-record-card.html','ui://widget/next-result-table.html']);
      assert.deepEqual((await client.listResourceTemplates()).resourceTemplates, []);

      const listed = z.object({ entities: z.array(z.object({ name: z.string() })) }).parse(JSON.parse(await call('list_entities', {})));
      assert.equal(listed.entities.some(e => e.name === 'invoice'), identity === 'admin');
      assert.equal(JSON.parse(await call('describe_entity', { entity: 'ticket' })).name, 'ticket');
      const search = { entity: 'ticket', limit: 2 };
      const first = queryArgs.parse(JSON.parse(await call('search_records', search)));
      assert.ok(first.truncated && first.next_cursor);
      const next = queryArgs.parse(JSON.parse(await call('search_records', { ...search, cursor: first.next_cursor })));
      assert.equal(new Set([...first.rows,...next.rows].map(r => r.id)).size, 4);
      if (identity === 'ops.east') assert.ok([...first.rows,...next.rows].every(r => r.region_id === 1));
      const lookup = JSON.parse(await call('get_record', { entity: 'ticket', id: first.rows[0].id }));
      assert.equal(lookup.record.id, first.rows[0].id);
      assert.ok(lookup.related.customer.rows.length);
      assert.equal(Object.hasOwn(lookup.related, 'technician'), identity !== 'support');

      const agg = JSON.parse(await call('aggregate', { entity: 'ticket', group_by: ['technician_id'],
        metric: { op: 'count' }, filters: [{ field: 'status', op: 'eq', value: 'open' }] }));
      assert.equal(agg.group_count, agg.groups.length);
      assert.ok(agg.group_count > 0);
      assert.equal(agg.truncated, false);
      const args = { report_id: 'overdue_jobs', params: { customer_name: 'Acme' } };
      if (identity === 'support') {
        assert.equal(await call('run_report', args, true), await call('run_report', { ...args, report_id: 'unknown' }, true));
      } else {
        const result = queryArgs.pick({ rows: true, columns: true, truncated: true }).extend({ row_count: z.number() })
          .parse(JSON.parse(await call('run_report', args)));
        assert.ok(result.rows.length > 0);
        assert.equal(result.row_count, result.rows.length);
        assert.ok(result.rows.every(r => String(r.customer).includes('Acme')));
      }
      const invoice = { entity: 'invoice', filters: [{ field: 'amount', op: 'gt', value: 5000 },
        { field: 'status', op: 'eq', value: 'unpaid' }], sort: [{ field: 'issued_at', direction: 'desc' }], limit: 10 };
      if (identity === 'admin') {
        const result = queryArgs.parse(JSON.parse(await call('search_records', invoice)));
        assert.equal(result.rows.length, 10);
        assert.ok(result.truncated);
        assert.ok(result.rows.every(r => r.status === 'unpaid' && Number(r.amount) > 5000));
        assert.deepEqual(result.rows.map(r => r.issued_at), result.rows.map(r => r.issued_at).sort().reverse());
      } else {
        for (const [tool, args] of [['search_records', invoice], ['describe_entity', {}], ['get_record', { id: 1 }],
          ['aggregate', { group_by: [], metric: { op: 'count' } }]] as const) {
          const denied = await call(tool, { ...args, entity: 'invoice' }, true);
          assert.equal(denied, await call(tool, { ...args, entity: 'unknown' }, true));
          assert.doesNotMatch(denied, /SELECT|file:|localhost|node_modules|\.js:\d/i);
        }
      }
      await call('search_records', { entity: 'ticket', limit: 'sensitive-invalid-value' }, true);
    });
    const raw = readFileSync(log, 'utf8');
    assert.doesNotMatch(raw, /Acme|private-test-token|sensitive-invalid-value|issued_at|next_cursor|unpaid|5000/);
    const events = raw.trimEnd().split('\n').map(text => line.parse(JSON.parse(text)));
    assert.deepEqual(events.map(e => e.tool), calls);
    assert.ok(events.every(e => e.user === identity + '@fieldops.example' && e.role === identity.split('.')[0]));
    assert.ok(events.every(e => e.success ? e.error_code === null : e.error_code && e.row_count === 0));
    assert.ok(events.some(e => e.tool === 'search_records' && e.entity === 'ticket' && e.row_count === 2));
    assert.ok(events.some(e => e.tool === 'run_report' && e.report_id === 'overdue_jobs'));
    assert.equal(events.at(-1)?.error_code, 'INVALID_REQUEST');
  });
}

test('sliding rate window spans tools, logs rejection and admits calls after expiry', async () => {
  const directory = join(output, 'rate-config');
  cpSync(resolve('config'), directory, { recursive: true });
  const limitsFile = join(directory, 'limits.json');
  const limits = JSON.parse(readFileSync(limitsFile, 'utf8'));
  limits.rate_limit_per_user = { requests: 2, per_seconds: 1 };
  limits.query_log.log_filter_values = true;
  writeFileSync(limitsFile, JSON.stringify(limits));
  const log = join(output, 'rate.log');
  await withClient('admin', log, async client => {
    await invoke(client, 'search_records', { entity: 'job', filters: [{ field: 'status', op: 'eq', value: 'open' },
      { field: 'title', op: 'contains', value: 'private-free-text' }] });
    await invoke(client, 'list_entities', {});
    assert.match(await invoke(client, 'describe_entity', { entity: 'job' }, true), /Rate limit exceeded/);
    await new Promise(resolve => setTimeout(resolve, 1050));
    await invoke(client, 'list_entities', {});
  }, directory);
  const raw = readFileSync(log, 'utf8');
  assert.doesNotMatch(raw, /private-free-text|private-test-token/);
  const events = raw.trimEnd().split('\n').map(text => JSON.parse(text));
  assert.deepEqual(events.map(e => e.error_code), [null, null, 'RATE_LIMIT', null]);
  assert.deepEqual(events[0].filters, [{ field: 'status', op: 'eq', value: 'open' }]);
});
