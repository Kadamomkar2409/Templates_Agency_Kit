import type { CatalogTable } from '../adapters/database-adapter.js';
import { entitiesSchema, type ConfigFiles } from '../config/schemas.js';

type Entities = ConfigFiles['entities']['entities'];
type Field = Entities[string]['fields'][string];
const types: Record<string, Exclude<Field['type'], 'enum'>> = {
  int2: 'integer', int4: 'integer', int8: 'integer', numeric: 'decimal', float4: 'decimal', float8: 'decimal',
  varchar: 'string', text: 'string', bpchar: 'string', uuid: 'string', bool: 'boolean',
  date: 'date', timestamp: 'timestamp', timestamptz: 'timestamp',
};
const safeName = (name: string) => /^[A-Za-z_]\w*$/.test(name) && !Object.hasOwn(Object.prototype, name) && name !== 'prototype';

export function buildDraft(tables: CatalogTable[], previous: Entities = {}) {
  const entities: Entities = Object.create(null);
  const warnings: string[] = [];
  const aliases = new Map(Object.entries(previous).map(([alias, e]) => [e.table, alias]));
  const included = new Map<string, string>();
  for (const table of tables) {
    const alias = aliases.get(table.name) ?? table.name;
    const prior = Object.hasOwn(previous, alias) ? previous[alias] : undefined;
    const fields: Entities[string]['fields'] = Object.create(null);
    const candidates = new Set(table.joins.flatMap(join => join.local));
    const missing: string[] = [];
    for (const col of table.columns) {
      const label = table.name + '.' + col.name;
      const sensitive = /email|phone|ssn|tax|password|token|secret|salary|dob/i.test(col.name);
      if (sensitive) warnings.push(label + ' review: hide or mask?');
      if (!col.indexed) {
        warnings.push(label + ' excluded from filtering and sorting: no leading, unconditional B-tree index; reads may scan the table');
        if (candidates.has(col.name) || /(_id|status|name|date|_at)$/i.test(col.name)) missing.push(col.name);
      }
      if (!safeName(col.name) || prior?.hidden_columns?.includes(col.name)) {
        warnings.push(label + ' omitted: excluded column or unsupported identifier');
        continue;
      }
      const flags = { filterable: col.indexed, sortable: col.indexed,
        masked: prior?.fields[col.name]?.masked ?? (sensitive ? 'redact' as const : undefined) };
      if (col.enumValues?.length) fields[col.name] = { type: 'enum', values: col.enumValues, ...flags };
      else if (Object.hasOwn(types, col.type)) fields[col.name] = { type: types[col.type], ...flags };
      else warnings.push(label + ' omitted: unsupported column type');
    }
    if (table.estimatedRows > 500000 && (missing.length || table.columns.every(c => !c.indexed))) {
      warnings.push(table.name + ' exceeds 500,000 estimated rows; review unindexed filter candidates: ' + (missing.join(', ') || 'all columns'));
    }
    if (!table.primaryKey.length) { warnings.push(table.name + ' omitted: no primary key'); continue; }
    const key = table.primaryKey[0];
    if (table.primaryKey.length !== 1 || !Object.hasOwn(fields, key)) {
      warnings.push(table.name + ' omitted: primary key cannot be represented in entities.json');
      continue;
    }
    if (!safeName(alias) || Object.hasOwn(entities, alias) || (prior && prior.table !== table.name)) {
      warnings.push(table.name + ' omitted: unsupported or conflicting entity name');
      continue;
    }
    entities[alias] = { table: table.name, primary_key: key, description: prior?.description ?? table.name,
      fields, joins: Object.create(null), hidden_columns: prior?.hidden_columns };
    included.set(table.name, alias);
  }

  for (const table of tables) {
    const alias = included.get(table.name);
    if (!alias) continue;
    for (const fk of table.joins) {
      const target = included.get(fk.target);
      const [local] = fk.local;
      const [remote] = fk.remote;
      if (!target || !safeName(fk.name) || fk.local.length !== 1 || fk.remote.length !== 1 ||
          !Object.hasOwn(entities[alias].fields, local) || !Object.hasOwn(entities[target].fields, remote)) {
        warnings.push(table.name + '.' + fk.name + ' omitted: join cannot be represented');
        continue;
      }
      entities[alias].joins[fk.name] = { entity: target, local, remote };
    }
  }
  return { draft: entitiesSchema.parse({ entities }), warnings };
}
