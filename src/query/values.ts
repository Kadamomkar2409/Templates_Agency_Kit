import type { ConnectorConfig } from '../config/loader.js';

export type Field = ConnectorConfig['entities']['entities'][string]['fields'][string];

function dateValid(text: string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(text) || text.startsWith('0000')) return false;
  const date = new Date(text + 'T00:00:00Z');
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === text;
}

export function coerce(field: Field, value: unknown): string | number | boolean {
  switch (field.type) {
    case 'integer': {
      if (typeof value === 'number' && Number.isSafeInteger(value)) return value;
      if (typeof value === 'string' && /^[+-]?\d{1,19}$/.test(value)) {
        const n = BigInt(value);
        if (BigInt.asIntN(64, n) === n) return Number.isSafeInteger(Number(n)) ? Number(n) : n.toString();
      }
      break;
    }
    case 'decimal':
      if (typeof value === 'number' && Number.isFinite(value)) return value;
      if (typeof value === 'string' && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) &&
          Number.isFinite(Number(value)) && value.length <= 200) return value;
      break;
    case 'boolean':
      if (value === true || value === 'true') return true;
      if (value === false || value === 'false') return false;
      break;
    case 'date':
      if (typeof value === 'string' && dateValid(value)) return value;
      break;
    case 'timestamp':
      if (typeof value === 'string' && dateValid(value.slice(0, 10)) &&
          /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-](?:0\d|1[0-5]):[0-5]\d)$/.test(value)) return value;
      break;
    case 'enum':
      if (typeof value === 'string' && field.values.includes(value) && !value.includes('\0')) return value;
      break;
    case 'string':
      if (typeof value === 'string' && !value.includes('\0') && [...value].length <= 200) return value;
      break;
  }
  throw new Error('Invalid value for ' + field.type + ' field');
}
