import type { AggregateOperation, ReadOperation } from '../../query/read-plan.js';

const quote = (id: string) => '"' + id.replaceAll('"', '""') + '"';
const slot = (index: number) => '$' + index;
const comparison = { eq: '=', ne: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=', scope_eq: 'IS NOT DISTINCT FROM' };

function predicate({ field, op, slots }: ReadOperation['predicates'][number]) {
  const column = quote(field);
  const args = slots.map(slot);
  switch (op) {
    case 'between': return `${column} BETWEEN ${args[0]} AND ${args[1]}`;
    case 'in': return `${column} IN (${args.join(', ')})`;
    case 'contains': return `${column} ILIKE ${args[0]} ESCAPE '!'`;
    case 'is_null': return `(${column} IS NULL) = ${args[0]}`;
    default: return `${column} ${comparison[op]} ${args[0]}`;
  }
}

function continuation(order: ReadOperation['order'], after: (number | null)[]) {
  let tail = 'FALSE';
  for (let i = order.length - 1; i >= 0; i--) {
    const column = quote(order[i].field);
    const index = after[i];
    if (index === null) {
      tail = `(${column} IS NULL AND ${tail})`;
    } else {
      const p = slot(index);
      const advance = order[i].direction === 'asc' ? '>' : '<';
      tail = `(${column} ${advance} ${p} OR ${column} IS NULL OR (${column} = ${p} AND ${tail}))`;
    }
  }
  return tail;
}

export function renderRead(read: ReadOperation): string {
  const columns = read.columns.map(({ name, mask }) => {
    const col = quote(name);
    if (!mask) return col;
    const value = mask === 'last4' ? `'****' || right(${col}::text, 4)` : "'[redacted]'";
    return `CASE WHEN ${col} IS NOT NULL THEN ${value} END AS ${col}`;
  });
  if (read.order.length && !read.parent) {
    // Preserve exact numeric and sub-millisecond timestamp keys across driver decoding.
    columns.push(`ARRAY[${read.order.map(o => quote(o.field) + '::text').join(', ')}] AS "$cursor"`);
  }
  const parts = [`SELECT ${columns.join(', ')} FROM "public".${quote(read.table)}`];
  const conditions = read.predicates.map(predicate);
  if (read.parent) {
    const p = read.parent;
    const parentQuery = `SELECT ${quote(p.local)} FROM "public".${quote(p.table)} WHERE ${p.predicates.map(predicate).join(' AND ')}`;
    conditions.push(`${quote(p.remote)} = (${parentQuery})`);
  }
  if (read.after) conditions.push(continuation(read.order, read.after));
  if (conditions.length) parts.push('WHERE ' + conditions.join(' AND '));
  if (read.order.length) parts.push('ORDER BY ' + read.order.map(o =>
    quote(o.field) + (o.direction === 'asc' ? ' ASC' : ' DESC') + ' NULLS LAST').join(', '));
  parts.push('LIMIT ' + slot(read.limitSlot));
  return parts.join(' ');
}

export function renderAggregate(plan: AggregateOperation): string {
  const keys = plan.groupBy.map(quote);
  const metric = plan.metric;
  const field = metric.field === undefined ? '*' : quote(metric.field);
  const exact = metric.op === 'sum' || metric.op === 'avg';
  const functions = { count: 'COUNT', sum: 'SUM', avg: 'AVG', min: 'MIN', max: 'MAX' };
  const value = functions[metric.op] + '(' + field + (exact ? '::numeric' : '') + ')' + (exact ? '::text' : '');
  const projection = [...keys, value + ' AS "$value"'].join(', ');
  const parts = [`SELECT ${projection} FROM "public".${quote(plan.table)}`];
  if (plan.predicates.length) parts.push('WHERE ' + plan.predicates.map(predicate).join(' AND '));
  if (keys.length) {
    parts.push('GROUP BY ' + keys.join(', '));
    parts.push('ORDER BY ' + keys.map(key => key + ' ASC NULLS LAST').join(', '));
  }
  parts.push('LIMIT ' + slot(plan.limitSlot));
  return parts.join(' ');
}
