import { tokenizePlaceholders } from '../query/sql-placeholders.js';
import { fail } from './errors.js';
import type { ConfigFiles } from './schemas.js';

type Path = (string | number)[];
type Entity = ConfigFiles['entities']['entities'][string];

export function validateReferences(config: ConfigFiles): void {
  const { entities } = config.entities;
  const { roles, users, default_role } = config.roles;
  type File = 'roles' | 'reports' | 'entities';

  function entityAt(name: string, file: File, path: Path): Entity {
    if (!Object.hasOwn(entities, name)) fail(file, path, 'unknown entity');
    return entities[name];
  }
  function checkField(entity: string, field: string, file: File, path: Path) {
    if (!Object.hasOwn(entities[entity].fields, field)) fail(file, path, 'unknown field on ' + entity);
  }
  function checkRole(name: string, file: File, path: Path) {
    if (!Object.hasOwn(roles, name)) fail(file, path, 'unknown role');
  }

  for (const [name, entity] of Object.entries(entities)) {
    const path = ['entities', name];
    checkField(name, entity.primary_key, 'entities', [...path, 'primary_key']);
    for (const [i, column] of (entity.hidden_columns ?? []).entries()) {
      if (Object.hasOwn(entity.fields, column)) {
        fail('entities', [...path, 'hidden_columns', i], 'hidden column also appears in exposed fields');
      }
    }
    for (const [alias, rel] of Object.entries(entity.relations)) {
      const p = [...path, 'relations', alias];
      entityAt(rel.entity, 'entities', [...p, 'entity']);
      checkField(name, rel.local, 'entities', [...p, 'local']);
      checkField(rel.entity, rel.remote, 'entities', [...p, 'remote']);
    }
  }

  const attributes = new Set<string>();
  for (const [email, user] of Object.entries(users)) {
    checkRole(user.role, 'roles', ['users', email, 'role']);
    for (const key of Object.keys(user)) attributes.add(key);
  }
  if (default_role !== null) checkRole(default_role, 'roles', ['default_role']);

  for (const [name, role] of Object.entries(roles)) {
    const path = ['roles', name];
    role.entities.forEach((entity, i) => entityAt(entity, 'roles', [...path, 'entities', i]));
    for (const [name, filter] of Object.entries(role.row_filters)) {
      const p = [...path, 'row_filters', name];
      entityAt(name, 'roles', p);
      checkField(name, filter.field, 'roles', [...p, 'field']);
      if (typeof filter.equals === 'string' && filter.equals.startsWith('$user.')) {
        const attr = filter.equals.slice('$user.'.length);
        if (!/^[A-Za-z_]\w*$/.test(attr) || !attributes.has(attr)) {
          fail('roles', [...p, 'equals'], 'unknown user attribute');
        }
      }
    }
    for (const [name, fields] of Object.entries(role.hidden_fields)) {
      const p = [...path, 'hidden_fields', name];
      entityAt(name, 'roles', p);
      fields.forEach((field, i) => checkField(name, field, 'roles', [...p, i]));
    }
    for (const [i, reference] of (role.unmask ?? []).entries()) {
      const p = [...path, 'unmask', i];
      const [name, field] = reference.split('.');
      const entity = entityAt(name, 'roles', p);
      checkField(name, field, 'roles', p);
      if (!entity.fields[field].masked) fail('roles', p, 'field has no mask');
    }
  }

  const reserved = new Set(['user_region_id', 'row_limit']);
  for (const [name, report] of Object.entries(config.reports.reports)) {
    const p = ['reports', name];
    report.allowed_roles.forEach((role, i) => checkRole(role, 'reports', [...p, 'allowed_roles', i]));
    report.entities_touched.forEach((entity, i) => entityAt(entity, 'reports', [...p, 'entities_touched', i]));
    let tokens;
    try {
      tokens = tokenizePlaceholders(report.sql);
    } catch (error) {
      fail('reports', [...p, 'sql'], error instanceof Error ? error.message : 'invalid SQL quoting');
    }
    const used = new Set(tokens.map(token => token.name));
    for (const key of used) {
      if (!reserved.has(key) && !Object.hasOwn(report.params, key)) {
        fail('reports', [...p, 'sql'], 'undeclared placeholder :' + key);
      }
    }
    for (const key of Object.keys(report.params)) {
      if (reserved.has(key)) fail('reports', [...p, 'params', key], 'reserved engine parameter');
      if (!used.has(key)) fail('reports', [...p, 'params', key], 'parameter is unused in SQL');
    }
  }

  if (config.limits.default_rows > config.limits.max_rows) {
    fail('limits', ['default_rows'], 'must not exceed max_rows');
  }
  if (config.limits.statement_timeout_ms !== config.connection.statement_timeout_ms) {
    fail('limits', ['statement_timeout_ms'], 'must match connection.json $.statement_timeout_ms');
  }
}
