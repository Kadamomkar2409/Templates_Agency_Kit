import { createServer, type ServerResponse } from 'node:http';
import { OAuthGuard, OAuthModule, type NitroStackServer } from '@nitrostack/core';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { canonicalEmail } from '../access/email.js';
import { httpIdentity } from '../access/http-identity.js';
import { calls, config } from '../modules/connector/runtime.js';

function endpoint(name: string): string {
  const parsed = z.string().url().safeParse(process.env[name]);
  if (!parsed.success) throw new Error('Invalid or missing ' + name);
  const url = new URL(parsed.data);
  if (url.username || url.password || url.search || url.hash ||
      !(url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname)))) {
    throw new Error('Use HTTPS or loopback HTTP for ' + name);
  }
  return parsed.data;
}

function json(res: ServerResponse, status: number, data: object) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

const claims = z.object({ email: z.string().email(), email_verified: z.literal(true), exp: z.number().finite(),
  nbf: z.number().finite().optional(), iss: z.string(), sub: z.string().min(1) });

export async function startHttp(server: NitroStackServer) {
  const port = z.coerce.number().int().min(1).max(65535).parse(process.env.PORT ?? '8181');
  const origin = 'http://127.0.0.1:' + port;
  const resource = origin + '/mcp';
  const issuer = endpoint('DBC_OAUTH_ISSUER');
  const jwksUri = endpoint('DBC_OAUTH_JWKS_URL');
  const audience = z.string().min(1).parse(process.env.DBC_OAUTH_AUDIENCE);
  OAuthModule.forRoot({ required: true, resourceUri: resource, authorizationServers: [issuer],
    issuer, audience, jwksUri, allowInsecureTokenDecode: false });
  const guard = new OAuthGuard();

  async function authenticate(header: string | undefined) {
    const token = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(header ?? '')?.[1];
    if (!token) return;
    // Supply only the transport credential to a fresh guard context.
    const context = server.createExecutionContext();
    context.metadata = { authorization: 'Bearer ' + token };
    if (!await guard.canActivate(context)) return;
    // Core's verified introspection projection omits email. Read it from the same signed JWT.
    const payload = claims.safeParse(JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')));
    if (!payload.success) return;
    const { exp, nbf, iss, email } = payload.data;
    const now = Date.now() / 1000;
    if (iss !== issuer || exp <= now || (nbf !== undefined && nbf > now)) return;
    return canonicalEmail(email);
  }

  const http = createServer(async (req, res) => {
    try {
      if (req.headers.host !== new URL(origin).host || (req.headers.origin && req.headers.origin !== origin)) {
        return json(res, 403, { error: 'Forbidden' });
      }
      if (req.method === 'GET' && ['/.well-known/oauth-protected-resource/mcp','/.well-known/oauth-protected-resource'].includes(req.url ?? '')) {
        return json(res, 200, { resource, authorization_servers: [issuer], bearer_methods_supported: ['header'],
          scopes_supported: ['openid','email'] });
      }
      if (req.url !== '/mcp') return json(res, 404, { error: 'Not found' });
      const start = performance.now();
      const email = await authenticate(req.headers.authorization).catch(() => undefined);
      if (!email || !Object.hasOwn(config.roles.users, email)) {
        calls.authenticationDenied(email ?? '', start);
        res.setHeader('WWW-Authenticate', 'Bearer resource_metadata="' + origin + '/.well-known/oauth-protected-resource/mcp"');
        return json(res, 401, { error: 'Unauthorized' });
      }
      if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return json(res, 405, { error: 'Method not allowed' });
      }
      await httpIdentity.run(email, async () => {
        const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
        const mcp = server.createConfiguredMcpServer();
        res.once('close', () => { void mcp.close(); });
        await mcp.connect(transport);
        await transport.handleRequest(req, res);
      });
    } catch {
      if (!res.headersSent) json(res, 500, { error: 'Request failed' });
      else res.end();
    }
  });
  await new Promise<void>((resolve, reject) => http.once('error', reject).listen(port, '127.0.0.1', resolve));
}
