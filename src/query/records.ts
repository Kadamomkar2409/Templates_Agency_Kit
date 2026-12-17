import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { AccessContext } from '../access/context.js';
import type { DatabaseAdapter } from '../adapters/database-adapter.js';
import type { ConnectorConfig } from '../config/loader.js';
import { CursorSigner } from './cursor.js';
import type { BoundValue, ParameterizedPlan } from './plan.js';
import type { Order, ReadOperation } from './read-plan.js';
import { coerce, type Field } from './values.js';

const filter = z.object({
  field: z.string(), op: z.enum(['eq','ne','gt','gte','lt','lte','in','contains','between','is_null']),
  value: z.unknown(),
}).strict();
const search = z.object({
  entity: z.string(), filters: z.array(filter).min(1).optional(),
  sort: z.array(z.object({ field: z.string(), direction: z.enum(['asc','desc']) }).strict()).min(1).optional(),
  limit: z.number().int().positive().safe().optional(), cursor: z.string().nullable().optional(),
}).strict();
const lookup = z.object({ entity: z.string(), id: z.unknown() }).strict();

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
function scope(config: ConnectorConfig, ctx: AccessContext, name: string, selection?: readonly string[]) {
  const entities = config.entities.entities;
  if (!ctx.callerId || !ctx.role || !ctx.allowedEntities.includes(name) || !Object.hasOwn(entities, name)) {
    throw new Error('Unknown or unavailable entity');
  }
  const entity = entities[name];
  const hidden = new Set(ctx.hiddenFields[name] ?? []);
  const masks = ctx.maskedFields[name] ?? {};
  const fields = new Map(Object.entries(entity.fields).map(([name, definition]) => [name, { name, definition }]));
  function field(key: string, purpose: 'policy' | 'select' | 'sort' | 'filter' | 'lookup') {
    const entry = fields.get(key);
    if (!entry || (purpose !== 'policy' && hidden.has(key))) throw new Error('Unknown or hidden field');
    const mask = Object.hasOwn(masks, key) ? masks[key] : undefined;
    if (mask && purpose !== 'policy' && purpose !== 'select') throw new Error('Masked field cannot be queried');
    if (purpose === 'filter' && !entry.definition.filterable) throw new Error('Field is not filterable');
    if (purpose === 'sort' && !entry.definition.sortable) throw new Error('Field is not sortable');
    return { ...entry, mask };
  }
  const names = selection ?? [...fields.keys()].filter(key => !hidden.has(key));
  if (!names.length || new Set(names).size !== names.length) throw new Error('Invalid field selection');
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
  constructor(private readonly config: ConnectorConfig, private readonly db: Pick<DatabaseAdapter<ReadOperation>, 'execute'>,
    private readonly signer: CursorSigner) {}

  buildSearch(ctx: AccessContext, input: unknown, selection?: readonly string[]) {
    const parsed = search.safeParse(input);
    if (!parsed.success) {
      const path = parsed.error.issues[0].path.join('.');
      throw new Error(path === 'cursor' ? 'Invalid cursor' : 'Invalid search request at ' + (path || 'root'));
    }
    const req = parsed.data;
    const scoped = scope(this.config, ctx, req.entity, selection);
    for (const f of req.filters ?? []) {
      const { name, definition } = scoped.field(f.field, 'filter');
      const slots = filterValues(f, definition, this.config.limits.max_filter_values).map(scoped.bind);
      scoped.predicates.push({ field: name, op: f.op, slots });
    }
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
    return { operation, parameters: scoped.parameters, binding, limit };
  }

  async searchRecords(ctx: AccessContext, input: unknown, selection?: readonly string[]) {
    const plan = this.buildSearch(ctx, input, selection);
    const fetched = await this.db.execute(plan);
    const truncated = fetched.length > plan.limit;
    const page = fetched.slice(0, plan.limit);
    const next_cursor = truncated ? this.signer.issue(plan.binding, page[page.length - 1].$cursor as (string | null)[]) : null;
    const rows = page.map(row => Object.fromEntries(plan.operation.columns.map(c => [c.name, row[c.name]])));
    const columns = plan.operation.columns.map(c => ({ name: c.name, type: c.type, masked: Boolean(c.mask) }));
    return { rows, columns, next_cursor, truncated, row_count: rows.length };
  }

  buildGet(ctx: AccessContext, input: unknown, selection?: readonly string[]): ParameterizedPlan<ReadOperation> {
    const parsed = lookup.safeParse(input);
    if (!parsed.success) throw new Error('Invalid record lookup');
    const { entity, id } = parsed.data;
    const scoped = scope(this.config, ctx, entity, selection);
    const key = scoped.entity.primary_key;
    const { definition } = scoped.field(key, 'lookup');
    scoped.predicates.push({ field: key, op: 'eq', slots: [scoped.bind(coerce(definition, id))] });
    return { operation: { table: scoped.entity.table, columns: scoped.columns, predicates: scoped.predicates, order: [],
      after: null, limitSlot: scoped.bind(1) }, parameters: scoped.parameters };
  }

  async getRecord(ctx: AccessContext, input: unknown, selection?: readonly string[]) {
    const [row] = await this.db.execute(this.buildGet(ctx, input, selection));
    if (!row) throw new Error('Record not found');
    return row;
  }
}
