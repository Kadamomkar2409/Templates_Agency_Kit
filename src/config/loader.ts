import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { fail } from './errors.js';
import {
  connectionSchema, entitiesSchema, limitsSchema, reportsSchema, rolesSchema,
  type ConfigFiles,
} from './schemas.js';
import { validateReferences } from './validate.js';

type DeepReadonly<T> = { readonly [K in keyof T]: DeepReadonly<T[K]> };
export type ConnectorConfig = DeepReadonly<ConfigFiles & {
  connection: ConfigFiles['connection'] & { user: 'connector_ro'; password: string };
}>;
export const CONNECTOR_CONFIG = Symbol('ConnectorConfig');

function freeze(value: object): void {
  for (const child of Object.values(value)) {
    if (child !== null && typeof child === 'object') freeze(child);
  }
  Object.freeze(value);
}

// JSON objects can carry keys that ordinary JavaScript object maps inherit or silently discard.
function checkKeys(file: keyof ConfigFiles, value: unknown, path: (string | number)[]): void {
  if (!value || typeof value !== 'object') return;
  for (const [key, child] of Object.entries(value)) {
    const next = [...path, Array.isArray(value) ? Number(key) : key];
    if (Object.hasOwn(Object.prototype, key) || key === 'prototype') fail(file, next, 'reserved object key');
    checkKeys(file, child, next);
  }
}

function read<S extends z.ZodTypeAny>(dir: string, file: keyof ConfigFiles, schema: S): z.output<S> {
  let text: string;
  try {
    text = readFileSync(join(dir, file + '.json'), 'utf8');
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    fail(file, [], code === 'ENOENT' ? 'file is missing' : 'cannot read file');
  }
  let json: unknown;
  try {
    json = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    // Native JSON syntax errors can include the source text.
    fail(file, [], 'invalid JSON');
  }
  checkKeys(file, json, []);
  const result = schema.safeParse(json, {
    errorMap(issue, ctx) {
      if (issue.code === 'invalid_type' && issue.received === 'undefined') return { message: 'is required' };
      if (issue.code === 'invalid_union_discriminator') return { message: 'unsupported field type' };
      if (issue.code === 'invalid_enum_value' && issue.path.at(-1) !== 'masked') {
        return { message: 'must be one of ' + issue.options.join(', ') };
      }
      if (issue.code === 'invalid_union') return { message: 'must be a string, number, boolean or null' };
      return { message: ctx.defaultError };
    },
  });
  if (!result.success) {
    const issue = result.error.issues[0];
    if (issue.code === 'unrecognized_keys') fail(file, [...issue.path, issue.keys[0]], 'unknown key');
    fail(file, issue.path, issue.message);
  }
  return result.data;
}

export function loadConfig(directory = process.env.DBC_CONFIG_DIR ?? './config'): ConnectorConfig {
  const config: ConfigFiles = {
    connection: read(directory, 'connection', connectionSchema),
    entities: read(directory, 'entities', entitiesSchema),
    roles: read(directory, 'roles', rolesSchema),
    reports: read(directory, 'reports', reportsSchema),
    limits: read(directory, 'limits', limitsSchema),
  };
  validateReferences(config);
  const name = config.connection.secret_ref.slice('env:'.length);
  const password = process.env[name];
  if (!password) {
    const reason = password === undefined ? 'missing' : 'empty';
    fail('connection', ['secret_ref'], `environment variable ${name} is ${reason}`);
  }
  const connection = { ...config.connection, user: 'connector_ro' as const, password };
  Object.defineProperty(connection, 'password', { enumerable: false });
  const resolved = { ...config, connection };
  freeze(resolved);
  return resolved;
}
