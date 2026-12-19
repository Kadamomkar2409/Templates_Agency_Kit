import { canonicalEmail } from '../access/email.js';
import { z } from 'zod';

const text = z.string().min(1, 'must not be empty');
const identifier = text.regex(/^[A-Za-z_][A-Za-z0-9_]*$/, 'must be an identifier');
const positive = z.number().int().positive('must be positive');
const scalar = z.union([z.string(), z.number().finite(), z.boolean(), z.null()]);
const names = z.array(identifier);
const host = text.regex(/^(?:[A-Za-z0-9_.-]+|\[[A-Fa-f0-9:]+\])$/, 'must be a hostname or IP address without credentials or port');
const map = <S extends z.ZodTypeAny>(value: S) => z.record(identifier, value);

export const connectionSchema = z.object({
  driver: z.enum(['postgres', 'mysql', 'sqlserver', 'mongodb']),
  host,
  database: text,
  secret_ref: z.string().regex(/^env:[A-Za-z_][A-Za-z0-9_]*$/, 'must have the form env:NAME'),
  read_replica: host.nullable(),
  statement_timeout_ms: positive,
}).strict();

const fieldOptions = {
  filterable: z.boolean(),
  sortable: z.boolean(),
  masked: z.enum(['last4', 'redact'], { errorMap: () => ({ message: 'must be last4 or redact' }) }).optional(),
};
const enumValues = z.array(text).min(1, 'must contain at least one value');
const field = z.discriminatedUnion('type', [
  z.object({ type: z.enum(['integer', 'decimal', 'string', 'date', 'timestamp', 'boolean']), ...fieldOptions }).strict(),
  z.object({ type: z.literal('enum'), values: enumValues, ...fieldOptions }).strict(),
]);

const entity = z.object({
  table: text,
  primary_key: identifier,
  description: text,
  fields: map(field),
  hidden_columns: names.optional(),
  joins: map(z.object({ entity: identifier, local: identifier, remote: identifier }).strict()),
}).strict();
export const entitiesSchema = z.object({ entities: map(entity) }).strict();

// User entries are attribute maps with one mandatory key. Attributes can be used in row filters.
const user = z.object({ role: identifier }).catchall(scalar);
const role = z.object({
  entities: names,
  row_filters: map(z.object({ field: identifier, equals: scalar }).strict()),
  hidden_fields: map(names),
  unmask: z.array(z.string().regex(/^[A-Za-z_]\w*\.[A-Za-z_]\w*$/, 'must have the form entity.field')).optional(),
}).strict();
export const rolesSchema = z.object({
  users: z.record(z.string().email(), user).transform((users, ctx) => {
    const normalized: typeof users = {};
    for (const [email, policy] of Object.entries(users)) {
      const key = canonicalEmail(email);
      if (Object.hasOwn(normalized, key)) {
        ctx.addIssue({ code: 'custom', message: 'duplicate email after lowercase normalization', path: [email] });
        return z.NEVER;
      }
      normalized[key] = policy;
    }
    return normalized;
  }),
  roles: map(role),
  default_role: identifier.nullable(),
}).strict();

const required = z.boolean();
const param = z.discriminatedUnion('type', [
  z.object({ type: z.enum(['integer', 'decimal']), required, min: z.number().finite().optional() }).strict(),
  z.object({ type: z.literal('string'), required, max_length: positive.optional() }).strict(),
  z.object({ type: z.enum(['date', 'timestamp', 'boolean']), required }).strict(),
  z.object({ type: z.literal('enum'), required, values: enumValues }).strict(),
]);
const report = z.object({
  description: text,
  allowed_roles: names,
  entities_touched: names,
  params: map(param),
  sql: text,
}).strict();
export const reportsSchema = z.object({ reports: map(report), _notes: z.string().optional() }).strict();

export const limitsSchema = z.object({
  max_rows: positive.max(100, 'must be at most 100'),
  default_rows: positive,
  statement_timeout_ms: positive,
  rate_limit_per_user: z.object({ requests: positive, per_seconds: positive }).strict(),
  max_filter_values: positive,
  query_log: z.object({ enabled: z.boolean(), log_filter_values: z.boolean() }).strict(),
}).strict();

export interface ConfigFiles {
  connection: z.infer<typeof connectionSchema>;
  entities: z.infer<typeof entitiesSchema>;
  roles: z.infer<typeof rolesSchema>;
  reports: z.infer<typeof reportsSchema>;
  limits: z.infer<typeof limitsSchema>;
}
