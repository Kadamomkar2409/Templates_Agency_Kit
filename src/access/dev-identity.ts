export function devEmail(env: NodeJS.ProcessEnv): string {
  if (env.DBC_DEV_USER_EMAIL !== undefined && env.NODE_ENV?.toLowerCase() === 'production') {
    throw new Error('DBC_DEV_USER_EMAIL is forbidden in production');
  }
  return env.DBC_DEV_USER_EMAIL ?? '';
}
