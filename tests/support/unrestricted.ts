import type { AccessContext } from '../../src/access/context.js';
import type { ConnectorConfig } from '../../src/config/loader.js';

export function unrestricted(config: ConnectorConfig, callerId: string): AccessContext {
  return { callerId, role: 'test-reader', allowedEntities: Object.keys(config.entities.entities),
    rowFilters: {}, hiddenFields: {}, maskedFields: {} };
}
