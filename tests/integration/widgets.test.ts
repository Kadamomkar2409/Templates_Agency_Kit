import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport, getDefaultEnvironment } from '@modelcontextprotocol/sdk/client/stdio.js';
import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js';
import { chromium } from 'playwright-core';
import { build } from 'esbuild';

const dir = mkdtempSync(join(tmpdir(),'connector-widgets-'));
const clients:Client[] = [];
const attack = '<script>throw 7</script>" autofocus onfocus="throw 8';
const search = {entity:'customer',limit:2};
const report = {report_id:'widget_values',params:{phrase:attack}};
let ops:Client;
let admin:Client;
let render:(name:string,data:unknown)=>string;
async function connect(user:string) {
  const client = new Client({name:'widget-test',version:'1'});
  clients.push(client);
  await client.connect(new StdioClientTransport({command:process.execPath,args:['--env-file=.env','dist/index.js'],
    env:{...getDefaultEnvironment(),NODE_ENV:'development',MCP_TRANSPORT_TYPE:'stdio',DBC_DEV_USER_EMAIL:user+'@fieldops.example',
      DBC_CONFIG_DIR:join(dir,'config'),DBC_QUERY_LOG:join(dir,'audit.log')},stderr:'ignore'}));
  return client;
}
async function invoke(client:Client,name:string,args:Record<string,unknown>) {
  const result = CallToolResultSchema.parse(await client.callTool({name,arguments:args}));
  assert.ok(!result.isError,'tool call failed: '+name);
  assert.ok(result.structuredContent);
  return result;
}
before(async () => {
  cpSync('config',join(dir,'config'),{recursive:true});
  const file = join(dir,'config','reports.json');
  const reports = JSON.parse(readFileSync(file,'utf8'));
  reports.reports.widget_values = {description:'Rendering fixture',allowed_roles:['ops'],entities_touched:[],params:{phrase:{type:'string',required:true}},
    sql:'SELECT n AS ordinal, :phrase AS label, NULL::text AS missing FROM generate_series(1,101) AS n ORDER BY n'};
  writeFileSync(file,JSON.stringify(reports));
  ops = await connect('ops.east');
  admin = await connect('admin');
  const renderer = '../../src/widgets/tests/render.tsx';
  ({renderResult:render} = await import(renderer));
});
after(async () => {
  await Promise.all(clients.map(client=>client.close()));
  rmSync(dir,{recursive:true,force:true});
});

test('table and card render the actual scoped tool output',async () => {
  const page = render('result-table',(await invoke(ops,'search_records',search)).structuredContent);
  assert.match(page,/Results truncated/);
  assert.match(page,/Masked/);
  assert.match(page,/class="num"/);
  const empty = await invoke(ops,'search_records',{entity:'customer',filters:[{field:'id',op:'eq',value:-1}]});
  assert.match(render('result-table',empty.structuredContent),/No rows returned/);
  const reportPage = render('result-table',(await invoke(ops,'run_report',report)).structuredContent);
  assert.ok(!reportPage.includes('<script>'));
  assert.match(reportPage,/&lt;script&gt;throw 7&lt;\/script&gt;&quot; autofocus onfocus=&quot;throw 8/);
  assert.match(reportPage,/—/);
  assert.match(reportPage,/Report truncated/);
  const card = render('record-card',(await invoke(ops,'get_record',{entity:'customer',id:1})).structuredContent);
  assert.match(card,/Masked/);
  assert.match(card,/<h2>jobs<\/h2>/);
  assert.doesNotMatch(card,/invoices|tax_id/);
  const allJoins = render('record-card',(await invoke(admin,'get_record',{entity:'customer',id:1})).structuredContent);
  assert.match(allJoins,/<h2>invoices<\/h2><p class="notice">Related list truncated/);
});

const executable = [process.env.CHROME_BIN, chromium.executablePath(),'/usr/bin/chromium','/usr/bin/google-chrome',
  'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(path=>path && existsSync(path));
test('bundled widget uses the MCP Apps bridge for sorting and cursor pages', async () => {
  assert.ok(executable, 'Set CHROME_BIN to an installed Chromium browser for the widget test');
  const bundle = await build({entryPoints:['src/widgets/tests/host.ts'],bundle:true,write:false,platform:'browser',format:'iife'});
  const browser = await chromium.launch({executablePath:executable,headless:true});
  try {
    const page = await browser.newPage({viewport:{width:480,height:600}});
    const calls:Record<string,unknown>[] = [];
    await page.exposeFunction('invoke', (name:string,args:Record<string,unknown>) => {
      assert.equal(name,'search_records'); calls.push(args); return invoke(ops,name,args);
    });
    await page.addScriptTag({content:bundle.outputFiles[0].text});
    const uri = 'ui://widget/next-result-table.html';
    const [resource] = (await ops.readResource({uri})).contents;
    assert.ok('text' in resource);
    const html = resource.text;
    const start = await invoke(ops,'search_records',search);
    async function open(input:Record<string,unknown>,result:typeof start) {
      await page.evaluate(async data => {
        const host = window as unknown as {openWidget:(html:string,input:Record<string,unknown>,result:unknown)=>Promise<void>};
        await host.openWidget(data.html,data.input,data.result);
      },{html,input,result});
    }
    await open(search,start);
    const frame = page.frameLocator('iframe');
    await frame.getByRole('button',{name:'Next'}).click({timeout:8000});
    await frame.getByText('Page 2',{exact:true}).waitFor();
    assert.equal(calls[0].cursor,start.structuredContent?.next_cursor);
    await frame.getByRole('button',{name:'Sort by id',exact:true}).click();
    await frame.getByText('Page 1',{exact:true}).waitFor();
    assert.deepEqual(calls[1],{...search,sort:[{field:'id',direction:'asc'}],cursor:null});
    await open(report,await invoke(ops,'run_report',report));
    await frame.getByRole('cell',{name:attack,exact:true}).first().waitFor();
    assert.equal(await frame.locator('td script, td [onfocus]').count(),0);
    await frame.getByRole('button',{name:'Next'}).click();
    assert.equal(await frame.locator('tbody td').first().innerText(),'11');
    assert.equal(calls.length,2);
  } finally { await browser.close(); }
});
