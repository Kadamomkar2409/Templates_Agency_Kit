import { httpIdentity, transportMode } from '../../access/http-identity.js';
import { canonicalEmail } from '../../access/email.js';
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseAccessError } from '../../adapters/postgres/permissions.js';
import { resolveAccess } from '../../access/resolver.js';
import type { AccessContext } from '../../access/context.js';
import type { ConnectorConfig } from '../../config/loader.js';
import type { z } from 'zod';

export const guidance = ' no free-form SQL; use run_report for named reports.';
export const filterGuidance = ' Filters support eq, ne, gt, gte, lt, lte, in, contains, between, and is_null.' + guidance;

type Outcome = { rows: unknown[] } | { groups: unknown[] } | { entities: unknown[] } |
  { name: string } | { record: unknown; related: Record<string, { rows: unknown[] }> };

function rowCount(result: Outcome) {
  if ('rows' in result) return result.rows.length;
  if ('groups' in result) return result.groups.length;
  if ('entities' in result) return result.entities.length;
  if ('related' in result) return 1 + Object.values(result.related).reduce((n, join) => n + join.rows.length, 0);
  return 1;
}

const messages = {
  ACCESS_DENIED: 'Access denied',
  RATE_LIMIT: 'Rate limit exceeded',
  UNAVAILABLE_ENTITY: 'Unknown or unavailable entity',
  UNAVAILABLE_REPORT: 'Unknown or unavailable report',
  NOT_FOUND: 'Record not found',
  QUERY_FAILED: 'Query failed',
  INVALID_REQUEST: 'Invalid tool arguments',
};

function errorCode(error: unknown): keyof typeof messages {
  if (!(error instanceof Error) || error instanceof DatabaseAccessError) return 'QUERY_FAILED';
  switch (error.message) {
    case 'Unknown or unavailable entity': return 'UNAVAILABLE_ENTITY';
    case 'Required access attribute is missing': return 'ACCESS_DENIED';
    case 'Unknown report': return 'UNAVAILABLE_REPORT';
    case 'Record not found': return 'NOT_FOUND';
    default: return 'INVALID_REQUEST';
  }
}

export class ToolCalls {
  private readonly windows = new Map<string, number[]>();
  constructor(private readonly config: ConnectorConfig, private readonly email: string,
    private readonly path = process.env.DBC_QUERY_LOG ?? './logs/query.log') {
    if (config.limits.query_log.enabled) mkdirSync(dirname(path), { recursive: true });
  }

  private admit(user: string, now: number) {
    const { requests, per_seconds } = this.config.limits.rate_limit_per_user;
    const recent = (this.windows.get(user) ?? []).filter(time => time > now - per_seconds * 1000);
    if (recent.length >= requests) return false;
    recent.push(now);
    this.windows.set(user, recent);
    return true;
  }

  private append(event: object) {
    try {
      appendFileSync(this.path, JSON.stringify(event) + '\n', { mode: 0o600 });
    } catch (error) {
      throw new Error('Query log unavailable', { cause: error });
    }
  }

  authenticationDenied(user: string, start: number) {
    if (this.config.limits.query_log.enabled) this.append({ timestamp: new Date().toISOString(), user, role: '',
      tool: 'http_auth', entity: null, row_count: 0, duration_ms: Math.round(performance.now() - start),
      success: false, error_code: 'UNAUTHORIZED' });
  }

  // Only log values whose configured type constrains their content. Free text may contain credentials.
  private filterValues(entity: string, input: Record<string, unknown>) {
    if (!Array.isArray(input.filters)) return [];
    const fields = this.config.entities.entities[entity].fields;
    return input.filters.flatMap(filter => {
      if (!filter || typeof filter.field !== 'string' || !Object.hasOwn(fields, filter.field)) return [];
      const type = fields[filter.field].type;
      return type === 'string' ? [] : [{ field: filter.field, op: filter.op, value: filter.value }];
    });
  }

  async run<S extends z.ZodType, R extends Outcome>(tool: string, schema: S, input: unknown,
    handle: (access: AccessContext, args: z.output<S>) => R | Promise<R>): Promise<R> {
    const start = performance.now();
    const user = canonicalEmail(transportMode() === 'http' ? httpIdentity.getStore() ?? '' : this.email);
    const users = this.config.roles.users;
    const role = Object.hasOwn(users, user) ? users[user].role : '';
    const args: Record<string, unknown> = input && typeof input === 'object' ? Object.fromEntries(Object.entries(input)) : {};
    const entity = typeof args.entity === 'string' && Object.hasOwn(this.config.entities.entities, args.entity) ? args.entity : null;
    const report_id = typeof args.report_id === 'string' && Object.hasOwn(this.config.reports.reports, args.report_id) ? args.report_id : null;
    let code: keyof typeof messages | null = null;
    let count = 0;
    try {
      if (transportMode() === 'http' && !role) {
        code = 'ACCESS_DENIED';
        throw new Error(messages.ACCESS_DENIED);
      }
      if (!this.admit(user, start)) {
        code = 'RATE_LIMIT';
        throw new Error(messages.RATE_LIMIT);
      }
      const result = await handle(resolveAccess(this.config, user), schema.parse(input));
      count = rowCount(result);
      return result;
    } catch (error) {
      code ??= errorCode(error);
      throw new Error(messages[code], { cause: error });
    } finally {
      if (this.config.limits.query_log.enabled) {
        const filters = !code && entity && this.config.limits.query_log.log_filter_values && Array.isArray(args.filters)
          ? this.filterValues(entity, args) : undefined;
        const event = { timestamp: new Date().toISOString(), user, role, tool,
          ...(tool === 'run_report' ? { report_id } : { entity }), row_count: count,
          duration_ms: Math.round(performance.now() - start), success: !code, error_code: code, filters };
        this.append(event);
      }
    }
  }
}
