export type Mask = 'redact' | 'last4';
export interface AccessContext {
  readonly callerId: string;
  readonly role: string;
  readonly allowedEntities: readonly string[];
  readonly rowFilters: Readonly<Record<string, readonly { field: string; equals: string | number | boolean | null }[]>>;
  readonly hiddenFields: Readonly<Record<string, readonly string[]>>;
  readonly maskedFields: Readonly<Record<string, Readonly<Record<string, Mask>>>>;
}
