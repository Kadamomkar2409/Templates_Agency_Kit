import type { Mask } from '../access/context.js';
import type { ConfigFiles } from '../config/schemas.js';

export type FieldType = ConfigFiles['entities']['entities'][string]['fields'][string]['type'];
export type Operator = 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte' | 'in' | 'contains' | 'between' | 'is_null';
export interface Order { field: string; direction: 'asc' | 'desc' }
export interface ParentLookup {
  table: string;
  local: string;
  remote: string;
  predicates: ReadOperation['predicates'];
}
export interface ReadOperation {
  table: string;
  columns: { name: string; type: FieldType; mask?: Mask }[];
  predicates: { field: string; op: Operator | 'scope_eq'; slots: number[] }[];
  order: Order[];
  // Parameter positions are one-based. A null boundary is represented by a null slot.
  after: (number | null)[] | null;
  limitSlot: number;
  parent?: ParentLookup;
}

export type Metric = { op: 'count'; field?: string } | { op: 'sum' | 'avg' | 'min' | 'max'; field: string };
export interface AggregateOperation {
  table: string;
  groupBy: string[];
  metric: Metric;
  predicates: ReadOperation['predicates'];
  limitSlot: number;
}
export type RecordOperation = ReadOperation | AggregateOperation;
