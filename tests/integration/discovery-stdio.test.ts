import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { before, after, test } from 'node:test';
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
    env:{...getDefaultEnvironment(), NODE_ENV:'development',DBC_DEV_USER_EMAIL:'support@fieldops.example'},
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
