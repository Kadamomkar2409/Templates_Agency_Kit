import { canonicalEmail } from './email.js';
import type { ConnectorConfig } from '../config/loader.js';
import type { AccessContext, Mask } from './context.js';

export function resolveAccess(config: ConnectorConfig, email: string): AccessContext {
  email = canonicalEmail(email);
  const { users, roles } = config.roles;
  const user = Object.hasOwn(users, email) ? users[email] : undefined;
  const rowFilters: Record<string, AccessContext['rowFilters'][string]> = {};
  const hiddenFields: Record<string, readonly string[]> = {};
  const maskedFields: Record<string, Record<string, Mask>> = {};
  if (!user) return { callerId: email, role: '', allowedEntities: [], rowFilters, hiddenFields, maskedFields };
  const role = roles[user.role];
  const allowedEntities = role.entities;
  for (const name of allowedEntities) {
    const policy = role.row_filters[name];
    if (policy) {
      let equals = policy.equals;
      if (typeof equals === 'string' && equals.startsWith('$user.')) {
        const attribute = equals.slice(6);
        if (!Object.hasOwn(user, attribute) || user[attribute] === null) throw new Error('Required access attribute is missing');
        equals = user[attribute];
      }
      rowFilters[name] = [{ field: policy.field, equals }];
    }
    const fields = roleFieldAccess(config, user.role, name);
    hiddenFields[name] = fields.hidden;
    maskedFields[name] = fields.masked;
  }
  return { callerId: email, role: user.role, allowedEntities, rowFilters, hiddenFields, maskedFields };
}

export function roleFieldAccess(config: ConnectorConfig, roleName: string, name: string) {
  const entity = config.entities.entities[name];
  const role = config.roles.roles[roleName];
  const hidden = [...(entity.hidden_columns ?? []), ...(role.hidden_fields[name] ?? [])];
  const masked = Object.fromEntries(Object.entries(entity.fields)
    .flatMap(([field, spec]) => spec.masked && !role.unmask?.includes(name + '.' + field)
      ? [[field, spec.masked] as const] : []));
  return { hidden, masked };
}
