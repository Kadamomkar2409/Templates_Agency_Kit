// Only trusted connector code supplies the operation. Caller data travels separately.
export type BoundValue = string | number | boolean | null | Date;
export interface ParameterizedPlan<Operation> {
  readonly operation: Operation;
  readonly parameters: readonly BoundValue[];
}
export type ResultRow = Record<string, unknown>;
