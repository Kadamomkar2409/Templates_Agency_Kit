import type { ConnectorConfig } from '../config/loader.js';
import { roleFieldAccess } from '../access/resolver.js';
import type { AccessContext } from '../access/context.js';
import type { PostgresAdapter } from '../adapters/postgres/adapter.js';
import type { BoundValue } from './plan.js';
import { tokenizePlaceholders } from './sql-placeholders.js';
import { coerce } from './values.js';

type Report = ConnectorConfig['reports']['reports'][string];
type Parameter = Report['params'][string];
const pgTypes = { integer: 'bigint', decimal: 'numeric', string: 'text', enum: 'text',
  date: 'date', timestamp: 'timestamptz', boolean: 'boolean' };
const forbidden = /^(insert|update|delete|drop|alter|create|grant|truncate|copy|call|do)$/i;

function compile(report: Report) {
  let first = true;
  const slots = new Map<string, number>();
  const tokens = tokenizePlaceholders(report.sql, token => {
    if (first && !/^(select|with)$/i.test(token)) throw new Error('expected SELECT or WITH');
    first = false;
    if (token === ';' || forbidden.test(token)) throw new Error('forbidden SQL token ' + token);
  });
  let sql = '';
  let end = 0;
  for (const token of tokens) {
    const name = token.name;
    if (!slots.has(name)) slots.set(name, slots.size + 1);
    const type = name === 'row_limit' || name === 'user_region_id' ? 'bigint' : pgTypes[report.params[name].type];
    sql += report.sql.slice(end, token.start) + '$' + slots.get(name) + '::' + type;
    end = token.end;
  }
  sql += report.sql.slice(end);
  // Bound the result even if the reviewed SQL omits its own LIMIT.
  if (!slots.has('row_limit')) slots.set('row_limit', slots.size + 1);
  return { sql: 'SELECT * FROM (\n' + sql + '\n) AS report_rows LIMIT $' + slots.get('row_limit') + '::bigint',
    names: [...slots.keys()] };
}

function sample(p: Parameter): BoundValue {
  switch (p.type) {
    case 'integer': return Math.ceil(p.min ?? 1);
    case 'decimal': return p.min ?? 1;
    case 'string': return 'x';
    case 'date': return '2000-01-01';
    case 'timestamp': return '2000-01-01T00:00:00Z';
    case 'boolean': return true;
    case 'enum': return p.values[0];
  }
}

function checkValue(p: Parameter, value: unknown): BoundValue {
  switch (p.type) {
    case 'string':
      if (typeof value === 'string' && !value.includes('\0') &&
        (p.max_length === undefined || [...value].length <= p.max_length)) return value;
      break;
    case 'integer':
    case 'decimal':
      if (typeof value === 'number' && Number.isFinite(value) && (p.type !== 'integer' || Number.isSafeInteger(value))
        && (p.min === undefined || value >= p.min)) return value;
      break;
    case 'boolean':
      if (typeof value === 'boolean') return value;
      break;
    default:
      return coerce({ ...p, filterable: false, sortable: false }, value);
  }
  throw new Error('Invalid report parameter of type ' + p.type);
}

function planTables(root: unknown) {
  const tables = new Set<string>();
  function visit(node: unknown) {
    if (!node || typeof node !== 'object') return;
    if ('Relation Name' in node && 'Schema' in node) tables.add(node.Schema + '.' + node['Relation Name']);
    for (const child of Object.values(node)) visit(child);
  }
  visit(root);
  return tables;
}

function restrictions(config: ConnectorConfig, report: Report, names: string[]) {
  const blocked = new Set<string>();
  for (const roleName of report.allowed_roles) {
    const role = config.roles.roles[roleName];
    for (const name of report.entities_touched) {
      if (!role.entities.includes(name)) throw new Error('role cannot access entity ' + name);
      const filter = role.row_filters[name];
      if (filter && (!names.includes('user_region_id') || filter.field !== 'region_id')) {
        throw new Error('row policy requires region_id and :user_region_id');
      }
      const { hidden, masked } = roleFieldAccess(config, roleName, name);
      for (const field of [...hidden, ...Object.keys(masked)]) blocked.add(field);
    }
  }
  return blocked;
}

function callerRegion(ctx: AccessContext, report: Report) {
  let region: number | null = null;
  for (const entity of report.entities_touched) {
    if (!ctx.allowedEntities.includes(entity)) throw new Error('Unknown report');
    for (const { field, equals } of ctx.rowFilters[entity] ?? []) {
      if (field !== 'region_id' || typeof equals !== 'number' || !Number.isSafeInteger(equals)
        || (region !== null && region !== equals)) throw new Error('Invalid report region');
      region = equals;
    }
  }
  return region;
}

export const REPORT_QUERIES = Symbol('REPORT_QUERIES');

export class ReportQueries {
  private readonly catalog = new Map<string, ReturnType<typeof compile> & { report: Report }>();
  private constructor(private readonly db: PostgresAdapter, private readonly limit: number) {}

  static async create(config: ConnectorConfig, db: PostgresAdapter) {
    const queries = new ReportQueries(db, config.limits.max_rows);
    for (const [id, report] of Object.entries(config.reports.reports)) {
      try {
        const { sql, names } = compile(report);
        const blocked = restrictions(config, report, names);
        const args = names.map(n => n === 'row_limit' ? queries.limit + 1 :
          n === 'user_region_id' ? 1 : sample(report.params[n]));
        const plan = await db.readReport('EXPLAIN (VERBOSE, FORMAT JSON) ' + sql, args);
        const actual = planTables(plan.rows[0]['QUERY PLAN']);
        const expected = new Set(report.entities_touched.map(e => 'public.' + config.entities.entities[e].table));
        if (actual.size !== expected.size || [...actual].some(t => !expected.has(t))) {
          throw new Error('planned tables differ from entities_touched');
        }
        const { columns } = await db.readReport('SELECT * FROM (' + sql + '\n) AS report_columns LIMIT 0', args);
        for (const column of columns) {
          if (blocked.has(column)) throw new Error('restricted output column ' + column);
        }
        queries.catalog.set(id, { sql, names, report });
      } catch (error) {
        throw new Error('Invalid report ' + id + ': ' + (error instanceof Error ? error.message : 'validation failed'), { cause: error });
      }
    }
    return queries;
  }

  async run_report(ctx: AccessContext, id: string, params: unknown) {
    const entry = this.catalog.get(id);
    if (!entry || !entry.report.allowed_roles.includes(ctx.role)) throw new Error('Unknown report');
    const { report, sql, names } = entry;
    const region = callerRegion(ctx, report);
    if (!params || typeof params !== 'object' || Array.isArray(params) ||
        Object.keys(params).some(key => !Object.hasOwn(report.params, key))) throw new Error('Invalid report parameters');
    const supplied = new Map(Object.entries(params));
    const args = names.map(name => {
      if (name === 'row_limit') return this.limit + 1;
      if (name === 'user_region_id') return region;
      const p = report.params[name];
      if (supplied.has(name)) return checkValue(p, supplied.get(name));
      if (p.required) throw new Error('Missing report parameter ' + name);
      return null;
    });
    const result = await this.db.readReport(sql, args);
    const rows = result.rows.slice(0, this.limit);
    return { columns: result.columns, column_types: result.column_types, rows, truncated: result.rows.length > this.limit, row_count: rows.length };
  }
}
