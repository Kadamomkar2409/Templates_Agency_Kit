import type { ParameterizedPlan, ResultRow } from '../query/plan.js';

export interface CatalogColumn {
  name: string;
  type: string;
  enumValues: string[] | null;
  indexed: boolean;
}
export interface CatalogJoin {
  name: string;
  target: string;
  local: string[];
  remote: string[];
}
export interface CatalogTable {
  name: string;
  estimatedRows: number;
  primaryKey: string[];
  columns: CatalogColumn[];
  joins: CatalogJoin[];
}

export interface DatabaseAdapter<Operation> {
  connect(): Promise<void>;
  close(): Promise<void>;
  healthCheck(): Promise<boolean>;
  introspect(): Promise<CatalogTable[]>;
  execute(plan: ParameterizedPlan<Operation>): Promise<ResultRow[]>;
}
