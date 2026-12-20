import { AsyncLocalStorage } from 'node:async_hooks';

export const httpIdentity = new AsyncLocalStorage<string>();

export function transportMode(): 'http' | 'stdio' {
  const value = process.env.MCP_TRANSPORT_TYPE ?? 'stdio';
  if (value !== 'http' && value !== 'stdio') throw new Error('Use the http or stdio transport');
  return value;
}
