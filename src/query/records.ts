import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { AccessContext } from '../access/context.js';
import type { DatabaseAdapter } from '../adapters/database-adapter.js';
import type { ConnectorConfig } from '../config/loader.js';
import { CursorSigner } from './cursor.js';
import type { BoundValue, ParameterizedPlan, ResultRow } from './plan.js';
import type { AggregateOperation, Metric, Order, ReadOperation, RecordOperation } from './read-plan.js';
import { coerce, type Field } from './values.js';

const filter = z.object({
  field: z.string(), op: z.enum(['eq','ne','gt','gte','lt','lte','in','contains','between','is_null']),
  value: z.unknown(),
}).strict();
export const search = z.object({
  entity: z.string(), filters: z.array(filter).min(1).optional(),
  sort: z.array(z.object({ field: z.string(), direction: z.enum(['asc','desc']) }).strict()).min(1).optional(),
  limit: z.number().int().positive().safe().optional(), cursor: z.string().nullable().optional(),
}).strict();
export const lookup = z.object({ entity: z.string(), id: z.union([z.string(), z.number(), z.boolean()]) }).strict();
export const aggregateRequest = z.object({
  entity: z.string(), group_by: z.array(z.string()).max(2),
  metric: z.discriminatedUnion('op', [
    z.object({ op: z.literal('count'), field: z.string().optional() }).strict(),
    z.object({ op: z.enum(['sum','avg','min','max']), field: z.string() }).strict(),
  ]),
  filters: z.array(filter).min(1).optional(),
}).strict();

// Check the original JSON before schema parsing can discard special object keys.
function checkRequestKeys(input: unknown) {
  const pending = [input];
  const seen = new Set<object>();
  while (pending.length) {
    const value = pending.pop();
    if (value === null || typeof value !== 'object' || seen.has(value)) continue;
    seen.add(value);
    const proto = Object.getPrototypeOf(value);
    if (!Array.isArray(value) && proto !== null && proto !== Object.prototype) throw new Error('Invalid request object');
    for (const [key, child] of Object.entries(value)) {
      if (['__proto__','constructor','prototype'].includes(key)) throw new Error('Invalid request key');
      pending.push(child);
    }
  }
}

function filterValues(f: z.infer<typeof filter>, definition: Field, maximum: number): BoundValue[] {
  if (f.op === 'is_null') {
    if (f.value === undefined) return [true];
    if (typeof f.value !== 'boolean') throw new Error('is_null requires a boolean');
    return [f.value];
  }
  if (f.op === 'contains' && definition.type !== 'string') throw new Error('contains requires a string field');
  if (f.op === 'in' || f.op === 'between') {
    if (!Array.isArray(f.value) || (f.op === 'between' ? f.value.length !== 2 : !f.value.length || f.value.length > maximum)) {
      throw new Error('Invalid value count for ' + f.op);
    }
    return f.value.map(v => coerce(definition, v));
  }
  return [coerce(definition, f.value)];
}

// Uses only field names recovered from the config, including for caller-supplied policy predicates.
function scope(config: ConnectorConfig, ctx: AccessContext, name: string, selection?: readonly string[] | null, allowEmpty = false) {
  const entities = config.entities.entities;
  if (!ctx.callerId || !ctx.role || !ctx.allowedEntities.includes(name) || !Object.hasOwn(entities, name)) {
    throw new Error('Unknown or unavailable entity');
  }
  const entity = entities[name];
  const hidden = new Set(ctx.hiddenFields[name] ?? []);
  const masks = ctx.maskedFields[name] ?? {};
  const fields = new Map(Object.entries(entity.fields).map(([name, definition]) => [name, { name, definition }]));
  function field(key: string, purpose: 'policy' | 'select' | 'sort' | 'filter' | 'lookup' | 'aggregate') {
    const entry = fields.get(key);
    if (!entry || (purpose !== 'policy' && hidden.has(key))) throw new Error('Unknown or hidden field');
    const mask = Object.hasOwn(masks, key) ? masks[key] : undefined;
    if (mask && purpose !== 'policy' && purpose !== 'select') throw new Error('Masked field cannot be queried');
    if (purpose === 'filter' && !entry.definition.filterable) throw new Error('Field is not filterable');
    if (purpose === 'sort' && !entry.definition.sortable) throw new Error('Field is not sortable');
    return { ...entry, mask };
  }
  const names = selection === null ? [] : selection ?? [...fields.keys()].filter(key => !hidden.has(key));
  if ((!names.length && selection !== null && !allowEmpty) || new Set(names).size !== names.length) throw new Error('Invalid field selection');
  const columns = names.map(key => {
    const { name, definition, mask } = field(key, 'select');
    return { name, type: definition.type, mask };
  });
  const parameters: BoundValue[] = [];
  const bind = (value: BoundValue) => parameters.push(value);
  const predicates: ReadOperation['predicates'] = (ctx.rowFilters[name] ?? []).map(({ field: key, equals }) => {
    const { name, definition } = field(key, 'policy');
    return { field: name, op: 'scope_eq', slots: [bind(equals === null ? null : coerce(definition, equals))] };
  });
  return { entity, field, columns, parameters, predicates, bind };
}

export class RecordQueries {
  constructor(private readonly config: ConnectorConfig, private readonly db: Pick<DatabaseAdapter<RecordOperation>, 'execute'>,
    private readonly signer: CursorSigner) {}

  private addFilters(scoped: ReturnType<typeof scope>, filters: z.infer<typeof filter>[] = []) {
    for (const f of filters) {
      const { name, definition } = scoped.field(f.field, 'filter');
      const slots = filterValues(f, definition, this.config.limits.max_filter_values).map(scoped.bind);
      scoped.predicates.push({ field: name, op: f.op, slots });
    }
  }

  buildSearch(ctx: AccessContext, input: unknown, selection?: readonly string[]) {
    checkRequestKeys(input);
    const parsed = search.safeParse(input);
    if (!parsed.success) {
      const path = parsed.error.issues[0].path.join('.');
      throw new Error(path === 'cursor' ? 'Invalid cursor' : 'Invalid search request at ' + (path || 'root'));
    }
    const req = parsed.data;
    const scoped = scope(this.config, ctx, req.entity, selection);
    this.addFilters(scoped, req.filters);
    const order: Order[] = (req.sort ?? []).map(item => ({
      field: scoped.field(item.field, 'sort').name, direction: item.direction,
    }));
    const seen = new Set<string>();
    for (const [index, item] of order.entries()) {
      if (seen.has(item.field) || (item.field === scoped.entity.primary_key && index !== order.length - 1)) {
        throw new Error('Duplicate sort field or non-final primary key');
      }
      seen.add(item.field);
    }
    if (!seen.has(scoped.entity.primary_key)) {
      scoped.field(scoped.entity.primary_key, 'sort');
      order.push({ field: scoped.entity.primary_key, direction: order.at(-1)?.direction ?? 'asc' });
    }
    const conditions = scoped.predicates.map(p => {
      const values = p.slots.map(index => scoped.parameters[index - 1]);
      return JSON.stringify([p.field, p.op, p.op === 'in' ? values.sort() : values]);
    }).sort();
    const binding = createHash('sha256').update(JSON.stringify([
      ctx.callerId, ctx.role, req.entity, scoped.entity.table, order, conditions, scoped.columns,
    ])).digest('base64url');
    const after = req.cursor == null ? null : this.signer.verify(req.cursor, binding, order.length)
      .map(value => value === null ? null : scoped.bind(value));
    const limit = Math.min(req.limit ?? this.config.limits.default_rows, this.config.limits.max_rows);
    const operation: ReadOperation = { table: scoped.entity.table, columns: scoped.columns, predicates: scoped.predicates,
      order, after, limitSlot: scoped.bind(limit + 1) };
    const sortable_fields = scoped.columns.filter(c => !c.mask && scoped.entity.fields[c.name].sortable).map(c => c.name);
    return { operation, parameters: scoped.parameters, binding, limit, sortable_fields };
  }

  async searchRecords(ctx: AccessContext, input: unknown, selection?: readonly string[]) {
    const plan = this.buildSearch(ctx, input, selection);
    const fetched = await this.db.execute(plan);
    const truncated = fetched.length > plan.limit;
    const page = fetched.slice(0, plan.limit);
    const next_cursor = truncated ? this.signer.issue(plan.binding, page[page.length - 1].$cursor as (string | null)[]) : null;
    const rows = page.map(row => Object.fromEntries(plan.operation.columns.map(c => [c.name, row[c.name]])));
    const columns = plan.operation.columns.map(c => ({ name: c.name, type: c.type, masked: Boolean(c.mask) }));
    return { rows, columns, sortable_fields: plan.sortable_fields, next_cursor, truncated, row_count: rows.length };
  }

  buildGet(ctx: AccessContext, input: unknown, selection?: readonly string[]): ParameterizedPlan<ReadOperation> & { entityName: string } {
    checkRequestKeys(input);
    const parsed = lookup.safeParse(input);
    if (!parsed.success) throw new Error('Invalid record lookup');
    const { entity, id } = parsed.data;
    const scoped = scope(this.config, ctx, entity, selection);
    const key = scoped.entity.primary_key;
    const { definition } = scoped.field(key, 'lookup');
    scoped.predicates.push({ field: key, op: 'eq', slots: [scoped.bind(coerce(definition, id))] });
    return { entityName: entity, operation: { table: scoped.entity.table, columns: scoped.columns, predicates: scoped.predicates, order: [],
      after: null, limitSlot: scoped.bind(1) }, parameters: scoped.parameters };
  }

  async getRecord(ctx: AccessContext, input: unknown, selection?: readonly string[]) {
    const plan = this.buildGet(ctx, input, selection);
    const [record] = await this.db.execute(plan);
    if (!record) throw new Error('Record not found');
    const related: Record<string, { rows: ResultRow[]; truncated: boolean }> = {};
    const displayColumns = (columns: ReadOperation['columns']) =>
      columns.map(c => ({ name: c.name, type: c.type, masked: Boolean(c.mask) }));
    const related_columns: Record<string, ReturnType<typeof displayColumns>> = {};
    const entity = this.config.entities.entities[plan.entityName];
    for (const [alias, join] of Object.entries(entity.joins)) {
      if (!ctx.allowedEntities.includes(join.entity)) continue;
      const target = scope(this.config, ctx, join.entity, undefined, true);
      const offset = target.parameters.length;
      // The parent lookup limit is its last binding and isn't used in the subquery.
      target.parameters.push(...plan.parameters.slice(0, plan.operation.limitSlot - 1));
      const predicates = plan.operation.predicates.map(p => ({ ...p, slots: p.slots.map(i => i + offset) }));
      const cap = 10;
      const operation: ReadOperation = {
        table: target.entity.table, columns: target.columns, predicates: target.predicates,
        order: [{ field: target.entity.primary_key, direction: 'asc' }], after: null, limitSlot: target.bind(cap + 1),
        parent: { table: entity.table, local: join.local, remote: join.remote, predicates },
      };
      const rows = await this.db.execute({ operation, parameters: target.parameters });
      related_columns[alias] = displayColumns(target.columns);
      related[alias] = { rows: rows.slice(0, cap), truncated: rows.length > cap };
    }
    return { record, related, columns: displayColumns(plan.operation.columns), related_columns };
  }

  buildAggregate(ctx: AccessContext, input: unknown): ParameterizedPlan<AggregateOperation> {
    checkRequestKeys(input);
    const parsed = aggregateRequest.safeParse(input);
    if (!parsed.success) throw new Error('Invalid aggregate request at ' + (parsed.error.issues[0].path.join('.') || 'root'));
    const req = parsed.data;
    const scoped = scope(this.config, ctx, req.entity, null);
    const groupBy = req.group_by.map(key => scoped.field(key, 'aggregate').name);
    if (new Set(groupBy).size !== groupBy.length) throw new Error('Duplicate group field');
    let metric: Metric = { op: 'count' };
    if (req.metric.field !== undefined) {
      const { name, definition } = scoped.field(req.metric.field, 'aggregate');
      const numeric = definition.type === 'integer' || definition.type === 'decimal';
      const temporal = definition.type === 'date' || definition.type === 'timestamp';
      if ((req.metric.op === 'sum' || req.metric.op === 'avg') && !numeric) throw new Error('Metric requires a numeric field');
      if ((req.metric.op === 'min' || req.metric.op === 'max') && !numeric && !temporal) throw new Error('Metric requires a numeric or temporal field');
      metric = { op: req.metric.op, field: name };
    }
    this.addFilters(scoped, req.filters);
    return { operation: { table: scoped.entity.table, groupBy, metric, predicates: scoped.predicates,
      limitSlot: scoped.bind(this.config.limits.max_rows + 1) }, parameters: scoped.parameters };
  }

  async aggregate(ctx: AccessContext, input: unknown) {
    const plan = this.buildAggregate(ctx, input);
    const rows = await this.db.execute(plan);
    const limit = this.config.limits.max_rows;
    const groups = rows.slice(0, limit).map(row => {
      const group = Object.fromEntries(plan.operation.groupBy.map(key => [key, row[key]]));
      const value = row.$value;
      const count = plan.operation.metric.op === 'count' ? Number(value) : undefined;
      return { group, value: Number.isSafeInteger(count) ? count : value };
    });
    return { groups, group_count: groups.length, truncated: rows.length > limit };
  }
}
