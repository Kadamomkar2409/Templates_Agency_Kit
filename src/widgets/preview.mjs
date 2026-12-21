import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { URL } from 'node:url';
import process from 'node:process';

// NitroStack Studio's dev command opens these same compiled pages on loopback.
const routes = new Map(['result-table', 'record-card'].map(name => [
  '/' + name, new URL('./out/' + name + '.html', import.meta.url),
]));
const option = process.argv.indexOf('--port');
const port = option < 0 ? 3001 : Number(process.argv[option + 1]);
createServer(async (request, response) => {
  const path = routes.get((request.url ?? '').split('?')[0]);
  if (request.method !== 'GET' || !path) { response.writeHead(404).end(); return; }
  try {
    const html = await readFile(path);
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
  } catch { response.writeHead(503).end('Build the widget bundles first.'); }
}).listen(port, '127.0.0.1', () => process.stdout.write('Ready on port ' + port + '\n'));
