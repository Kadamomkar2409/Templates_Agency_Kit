import type { AccessContext } from '../../access/context.js';
import type { ConnectorConfig } from '../../config/loader.js';

function visibleFields(config: ConnectorConfig, access: AccessContext, entity: string) {
  return Object.entries(config.entities.entities[entity].fields)
    .filter(([name]) => !access.hiddenFields[entity]?.includes(name))
    .map(([name, field]) => {
      const masked = Object.hasOwn(access.maskedFields[entity] ?? {}, name);
      return { name, type: field.type, masked, filterable: field.filterable && !masked,
        sortable: field.sortable && !masked };
    });
}

export function listEntities(config: ConnectorConfig, access: AccessContext) {
  return { entities: access.allowedEntities.map(name => ({
    name, fields: visibleFields(config, access, name).map(({ name, type, masked }) => ({ name, type, masked })),
  })) };
}

export function describeEntity(config: ConnectorConfig, access: AccessContext, entity: string) {
  if (!access.allowedEntities.includes(entity) || !Object.hasOwn(config.entities.entities, entity)) {
    throw new Error('Unknown or unavailable entity');
  }
  const fields = visibleFields(config, access, entity);
  const joins = Object.entries(config.entities.entities[entity].joins)
    .filter(([, join]) => access.allowedEntities.includes(join.entity))
    .map(([name, join]) => ({ name, entity: join.entity }));
  return { name: entity, fields, allowed_filters: fields.filter(f => f.filterable).map(f => f.name),
    allowed_sorts: fields.filter(f => f.sortable).map(f => f.name), joins };
}
