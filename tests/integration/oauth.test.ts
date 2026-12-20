import assert from 'node:assert/strict';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { before, after, test } from 'node:test';
import { z } from 'zod';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { StdioClientTransport, getDefaultEnvironment } from '@modelcontextprotocol/sdk/client/stdio.js';

const issuer = 'http://127.0.0.1:8180/realms/fieldops';
const root = resolve('dist');
mkdirSync(root, { recursive: true });
const folder = mkdtempSync(join(root, 'oauth-'));
const entry = join(folder, 'index.js');
const log = join(folder, 'http.jsonl');
const tokens: string[] = [];
let url: URL;
let child: ChildProcess;
let output = '';
let env: NodeJS.ProcessEnv;

async function waitFor(check: () => Promise<boolean>, seconds: number, message: string) {
  const until = Date.now() + seconds * 1000;
  while (Date.now() < until) {
    if (await check().catch(() => false)) return;
    await delay(300);
  }
  throw new Error(message);
}

async function grant(username: string, client_id = 'fixture-login', authority = issuer) {
  const password = process.env.DBC_KC_TEST_PASSWORD;
  assert.ok(password, 'Set DBC_KC_TEST_PASSWORD in .env for the auth profile');
  const response = await fetch(authority + '/protocol/openid-connect/token', { method: 'POST',
    body: new URLSearchParams({ client_id, username, password, grant_type: 'password', scope: 'openid' }) });
  assert.equal(response.status, 200, 'Keycloak grant failed for ' + client_id + '/' + username);
  const { access_token } = z.object({ access_token: z.string() }).parse(await response.json());
  tokens.push(access_token);
  return access_token;
}

before(async () => {
  const compiled = spawnSync(process.execPath, ['node_modules/typescript/bin/tsc','-p','tsconfig.json','--outDir',folder], { encoding:'utf8' });
  assert.equal(compiled.status, 0, compiled.stdout + compiled.stderr);
  await waitFor(async () => (await fetch(issuer + '/.well-known/openid-configuration')).ok, 150,
    'Local Keycloak unavailable. Start the auth profile with npm run test:auth.');
  const probe = createServer();
  await new Promise<void>(resolve => probe.listen(0, '127.0.0.1', resolve));
  const addr = probe.address();
  assert.ok(addr && typeof addr === 'object');
  await new Promise<void>(resolve => probe.close(() => resolve()));
  url = new URL('http://127.0.0.1:' + addr.port + '/mcp');
  env = { ...process.env, PORT:String(addr.port), NODE_ENV:'development', MCP_TRANSPORT_TYPE:'http', DBC_DEV_USER_EMAIL:'',
    DBC_OAUTH_ISSUER:issuer, DBC_OAUTH_AUDIENCE:'dbc-connector', DBC_OAUTH_JWKS_URL:issuer + '/protocol/openid-connect/certs', DBC_QUERY_LOG:log };
  child = spawn(process.execPath, [entry], { env, stdio:['ignore','pipe','pipe'], windowsHide:true });
  child.stdout?.on('data', data => { output += String(data); });
  child.stderr?.on('data', data => { output += String(data); });
  await waitFor(async () => {
    const r = await fetch(new URL('/.well-known/oauth-protected-resource/mcp', url));
    const info = z.object({ resource: z.string(), authorization_servers: z.array(z.string()) }).parse(await r.json());
    return info.resource === url.href && info.authorization_servers[0] === issuer;
  }, 20, 'HTTP connector did not advertise the fixture issuer');
});
after(async () => {
  if (child && child.exitCode === null && child.signalCode === null) {
    const exit = new Promise<void>(resolve => child.once('exit', () => resolve()));
    child.kill();
    await exit;
  }
  try {
    if (tokens.length) {
      const text = output + readFileSync(log, 'utf8');
      assert.ok(tokens.every(t => !text.includes(t)), 'credential found in connector output');
    }
  } finally {
    rmSync(folder, { recursive:true, force:true });
  }
});

function audit() {
  if (!existsSync(log)) return [];
  return readFileSync(log, 'utf8').trimEnd().split('\n').map(s => JSON.parse(s));
}

async function call(client: Client, name: string, args: Record<string, unknown>) {
  const result = await client.callTool({ name, arguments: args });
  return { failed: Boolean(result.isError), text: z.array(z.object({ text:z.string() })).parse(result.content)[0].text };
}

for (const [user, role, region] of [['admin','admin',0],['finance','finance',0],['ops.east','ops',1],
  ['ops.west','ops',2],['support','support',0]] as const) {
  test('verified HTTP identity matches stdio for all six tools: ' + user, async () => {
    const bearer = await grant(user);
    const http = new Client({ name:'oauth-test', version:'1' });
    const local = new Client({ name:'stdio-reference', version:'1' });
    const email = user + '@fieldops.example';
    try {
      await http.connect(new StreamableHTTPClientTransport(url, { requestInit:{ headers:{ Authorization:'Bearer ' + bearer } } }));
      await local.connect(new StdioClientTransport({ command:process.execPath, args:['--env-file=.env',entry],
        env:{ ...getDefaultEnvironment(), DBC_DEV_USER_EMAIL:email, MCP_TRANSPORT_TYPE:'stdio', NODE_ENV:'development',
          DBC_QUERY_LOG:join(folder,'reference.jsonl') }, stderr:'ignore' }));
      const id = region || 1;
      for (const [name, args] of [
        ['list_entities',{}], ['describe_entity',{entity:'customer'}],
        ['search_records',{entity:'customer',filters:[{field:'id',op:'eq',value:id}]}],
        ['get_record',{entity:'customer',id}], ['aggregate',{entity:'customer',group_by:['region_id'],metric:{op:'count'}}],
        ['run_report',{report_id:'overdue_jobs',params:{}}],
      ] as const) {
        const result = await call(http,name,args);
        assert.deepEqual(result, await call(local,name,args));
        assert.equal(result.failed, name === 'run_report' && (role === 'finance' || role === 'support'));
        if (name === 'search_records' && region) assert.equal(JSON.parse(result.text).rows[0].region_id, region);
        if (name === 'aggregate' && region) assert.deepEqual(JSON.parse(result.text).groups.map((g: {group:{region_id:number}}) => g.group.region_id), [region]);
        const event = audit().at(-1);
        assert.equal(event.user,email);
        assert.equal(event.role,role);
        assert.equal(event.tool,name);
      }
    } finally {
      await Promise.all([http.close(), local.close()]);
    }
  });
}

async function request(token?: string) {
  return fetch(url, { method:'POST', headers:{ Accept:'application/json, text/event-stream','Content-Type':'application/json',
    ...(token ? { Authorization:'Bearer ' + token } : {}) },
    body:JSON.stringify({ jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'list_entities',arguments:{}} }) });
}
async function rejection(token?: string, expectedUser = '') {
  const count = audit().length;
  const response = await request(token);
  assert.equal(response.status,401);
  assert.match(response.headers.get('www-authenticate') ?? '', /resource_metadata=/);
  assert.deepEqual(await response.json(), {error:'Unauthorized'});
  const events = audit().slice(count);
  assert.equal(events.length,1);
  assert.equal(events[0].user,expectedUser);
  assert.equal(events[0].success,false);
  assert.equal(events[0].error_code,'UNAUTHORIZED');
}
test('expired, premature, wrong issuer/audience, malformed and missing credentials are audited', async () => {
  await rejection();
  await rejection('not-a-token');
  await rejection(await grant('admin','fixture-other'));
  await rejection(await grant('admin','fixture-login',issuer.replace('127.0.0.1','localhost')));
  await rejection(await grant('admin','fixture-future'));
  const valid = await grant('admin');
  const [header,payload,sig] = valid.split('.');
  const corrupt = header + '.' + payload + '.' + (sig[0] === 'A' ? 'B' : 'A') + sig.slice(1);
  tokens.push(corrupt);
  await rejection(corrupt);
  const short = await grant('admin','fixture-expiry');
  assert.equal((await request(short)).status,200);
  const { exp, iat } = JSON.parse(Buffer.from(short.split('.')[1],'base64url').toString());
  assert.equal(exp - iat,5);
  await delay(Math.max(0,exp * 1000 - Date.now()) + 100);
  await rejection(short);
});
test('unknown, unverified and missing email are denied', async () => {
  await rejection(await grant('unmapped'), 'unmapped@fieldops.example');
  await rejection(await grant('unverified'));
  await rejection(await grant('admin','fixture-no-email'));
});
test('HTTP refuses a configured dev identity before listening', () => {
  const result = spawnSync(process.execPath,[entry],{env:{...env,DBC_DEV_USER_EMAIL:'admin@fieldops.example'},encoding:'utf8',timeout:10000});
  assert.equal(result.status,1);
  assert.match(result.stderr,/DBC_DEV_USER_EMAIL is forbidden on HTTP/);
});
