import type { ConnectorConfig } from '../config/loader.js';
import type { AccessContext, Mask } from './context.js';

export function resolveAccess(config: ConnectorConfig, email: string): AccessContext {
  const { users, roles } = config.roles;
  const user = Object.hasOwn(users, email) ? users[email] : undefined;
  const rowFilters: Record<string, AccessContext['rowFilters'][string]> = {};
  const hiddenFields: Record<string, readonly string[]> = {};
  const maskedFields: Record<string, Record<string, Mask>> = {};
  if (!user) return { callerId: email, role: '', allowedEntities: [], rowFilters, hiddenFields, maskedFields };
  const role = roles[user.role];
  const allowedEntities = role.entities;
  for (const name of allowedEntities) {
    const entity = config.entities.entities[name];
    const policy = role.row_filters[name];
    if (policy) {
      let equals = policy.equals;
      if (typeof equals === 'string' && equals.startsWith('$user.')) {
        const attribute = equals.slice(6);
        if (!Object.hasOwn(user, attribute)) throw new Error('Required access attribute is missing');
        equals = user[attribute];
      }
      rowFilters[name] = [{ field: policy.field, equals }];
    }
    hiddenFields[name] = [...(entity.hidden_columns ?? []), ...(role.hidden_fields[name] ?? [])];
    maskedFields[name] = Object.fromEntries(Object.entries(entity.fields)
      .flatMap(([field, spec]) => spec.masked && !role.unmask?.includes(name + '.' + field)
        ? [[field, spec.masked]] : []));
  }
  return { callerId: email, role: user.role, allowedEntities, rowFilters, hiddenFields, maskedFields };
}
