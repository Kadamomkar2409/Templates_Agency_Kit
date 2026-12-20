export function devEmail(env: NodeJS.ProcessEnv): string {
  if (env.DBC_DEV_USER_EMAIL !== undefined && env.NODE_ENV?.toLowerCase() === 'production') {
    throw new Error('DBC_DEV_USER_EMAIL is forbidden in production');
  }
  if (env.MCP_TRANSPORT_TYPE === 'http' && env.DBC_DEV_USER_EMAIL) {
    throw new Error('DBC_DEV_USER_EMAIL is forbidden on HTTP');
  }
  return env.DBC_DEV_USER_EMAIL ?? '';
}
