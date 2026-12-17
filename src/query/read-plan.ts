import type { Mask } from '../access/context.js';
import type { ConfigFiles } from '../config/schemas.js';

export type FieldType = ConfigFiles['entities']['entities'][string]['fields'][string]['type'];
export type Operator = 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte' | 'in' | 'contains' | 'between' | 'is_null';
export interface Order { field: string; direction: 'asc' | 'desc' }
export interface ReadOperation {
  table: string;
  columns: { name: string; type: FieldType; mask?: Mask }[];
  predicates: { field: string; op: Operator | 'scope_eq'; slots: number[] }[];
  order: Order[];
  // Parameter positions are one-based. A null boundary is represented by a null slot.
  after: (number | null)[] | null;
  limitSlot: number;
}
