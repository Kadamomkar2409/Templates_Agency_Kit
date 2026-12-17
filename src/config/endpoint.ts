import { fail } from './errors.js';
import type { ConfigFiles } from './schemas.js';

export interface Endpoint {
  readonly user: string;
  readonly password: string;
  readonly port?: number;
  readonly sslmode?: string;
  readonly rootCertificate?: string;
  readonly certificate?: string;
  readonly key?: string;
}

export function resolveEndpoint(config: ConfigFiles['connection']): Endpoint {
  const name = config.secret_ref.slice(4);
  const raw = process.env[name];
  const invalid = (reason: string): never => fail('connection', ['secret_ref'], reason);
  if (!raw) return invalid(`environment variable ${name} is ${raw === undefined ? 'missing' : 'empty'}`);
  let uri: URL;
  let user: string;
  let password: string;
  let database: string;
  try {
    uri = new URL(raw);
    user = decodeURIComponent(uri.username);
    password = decodeURIComponent(uri.password);
    database = decodeURIComponent(uri.pathname.slice(1));
    if (/\s/.test(raw) || uri.hash || !uri.hostname || !database || uri.port === '0') throw new Error();
  } catch {
    return invalid('malformed database connection URI');
  }
  const schemes = { postgres: ['postgres:', 'postgresql:'], mysql: ['mysql:'], sqlserver: ['sqlserver:'], mongodb: ['mongodb:', 'mongodb+srv:'] };
  if (!schemes[config.driver].includes(uri.protocol)) return invalid('URI scheme must match the configured driver');
  if (!user) return invalid('connection URI must contain a user');
  if (!password) return invalid('connection URI must contain a password');
  if (uri.hostname.toLowerCase() !== config.host.toLowerCase() || database !== config.database) {
    return invalid('URI host and database must match connection.json');
  }
  const params = uri.searchParams;
  const sslmode = params.get('sslmode') ?? undefined;
  if (config.driver === 'postgres') {
    for (const key of params.keys()) {
      if (!['sslmode', 'sslrootcert', 'sslcert', 'sslkey'].includes(key) || params.getAll(key).length !== 1) {
        return invalid('unsupported or duplicate PostgreSQL URI option');
      }
    }
    if (sslmode !== undefined && !['disable', 'require', 'verify-ca', 'verify-full'].includes(sslmode)) return invalid('unsupported TLS mode');
    if (sslmode === 'disable' && [...params.keys()].some(k => k !== 'sslmode')) return invalid('certificate options require TLS');
  }
  const endpoint = { user, password, port: uri.port ? Number(uri.port) : undefined, sslmode,
    rootCertificate: params.get('sslrootcert') ?? undefined, certificate: params.get('sslcert') ?? undefined,
    key: params.get('sslkey') ?? undefined };
  Object.defineProperty(endpoint, 'password', { enumerable: false });
  return Object.freeze(endpoint);
}
