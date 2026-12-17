import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { loadConfig } from '../../src/config/loader.js';

test('reads DBC_CONFIG_DIR and reports an absent file at the document root', t => {
  const directory = mkdtempSync(resolve(tmpdir(), 'dbc-config-'));
  const previous = process.env.DBC_CONFIG_DIR;
  t.after(() => {
    if (previous === undefined) delete process.env.DBC_CONFIG_DIR;
    else process.env.DBC_CONFIG_DIR = previous;
    rmSync(directory, { recursive: true, force: true });
  });
  process.env.DBC_CONFIG_DIR = directory;
  assert.throws(() => loadConfig(), { message: 'connection.json $: file is missing' });
  cpSync(resolve('config'), directory, { recursive: true });
  assert.equal(loadConfig().limits.max_rows, 100);
});

test('invalid JSON and invalid secret references never echo source values', t => {
  const directory = mkdtempSync(resolve(tmpdir(), 'dbc-config-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = resolve(directory, 'connection.json');
  const sensitive = randomBytes(32).toString('hex');
  writeFileSync(path, sensitive + ' invalid');
  assert.throws(() => loadConfig(directory), { message: 'connection.json $: invalid JSON' });
  writeFileSync(path, JSON.stringify({ ...JSON.parse(readFileSync(resolve('config/connection.json'), 'utf8')), secret_ref: sensitive }));
  assert.throws(() => loadConfig(directory), { message: 'connection.json $.secret_ref: must have the form env:NAME' });
});

test('accepts custom scalar user attributes, literal row filters and both mask kinds', t => {
  const directory = mkdtempSync(resolve(tmpdir(), 'dbc-config-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  cpSync(resolve('config'), directory, { recursive: true });
  const { roles, entities } = loadConfig();
  const ops = roles.roles.ops;
  const row_filters = {
    customer: { field: 'region_id', equals: 3 },
    technician: { field: 'name', equals: 'Alice' },
    job: { field: 'region_id', equals: '$user.branch' },
    ticket: { field: 'technician_id', equals: null },
  };
  writeFileSync(resolve(directory, 'roles.json'), JSON.stringify({
    users: { ...roles.users, 'test@example.com': { role: 'ops', branch: 3 } },
    roles: { ...roles.roles, ops: { ...ops, row_filters } },
    default_role: 'support',
  }));
  const customer = entities.entities.customer;
  writeFileSync(resolve(directory, 'entities.json'), JSON.stringify({ entities: {
    ...entities.entities, customer: { ...customer, fields: {
      ...customer.fields, active: { type: 'boolean', sortable: false, filterable: true, masked: 'redact' },
    } },
  } }));
  const config = loadConfig(directory);
  assert.deepEqual(config.roles.roles.ops.row_filters, row_filters);
  assert.equal(config.entities.entities.customer.fields.active.masked, 'redact');
});

test('loads all five repository documents using the default directory', () => {
  const cfg = loadConfig();
  assert.ok(cfg.connection.endpoint.user.length > 0);
  assert.deepEqual(Object.keys(JSON.parse(readFileSync('config/connection.json', 'utf8'))).sort(),
    ['database', 'driver', 'host', 'read_replica', 'secret_ref', 'statement_timeout_ms']);
  assert.equal(cfg.entities.entities.customer.primary_key, 'id');
  assert.deepEqual(cfg.entities.entities.job.joins.customer, { entity: 'customer', local: 'customer_id', remote: 'id' });
  assert.equal(cfg.roles.default_role, null);
  assert.ok(cfg.reports.reports.overdue_jobs);
  assert.equal(cfg.limits.max_rows, 100);
});

test('freezes every object and array including nested role policies', () => {
  const config = loadConfig();
  function checkFrozen(value: unknown) {
    if (value !== null && typeof value === 'object') {
      assert.ok(Object.isFrozen(value));
      Object.values(value).forEach(checkFrozen);
    }
  }
  checkFrozen(config);
  assert.equal(Reflect.set(config.roles.roles.ops.row_filters.job, 'field', 'id'), false);
  assert.equal(Reflect.set(config.roles.roles.ops.entities, '0', 'invoice'), false);
});

const failures = [
  ["connection-extra","connection.json $.extra: unknown key"],
  ["wrong-account","connection.json $.user: unknown key"],
  ["invalid-ref","connection.json $.secret_ref: must have the form env:NAME"],
  ["invalid-port","connection.json $.port: unknown key"],
  ["entity-extra","entities.json $.entities.job.extra: unknown key"],
  ["field-extra","entities.json $.entities.job.fields.title.extra: unknown key"],
  ["field-type","entities.json $.entities.job.fields.title.type: unsupported field type"],
  ["mask-kind","entities.json $.entities.customer.fields.phone.masked: must be last4 or redact"],
  ["enum-empty","entities.json $.entities.job.fields.status.values: must contain at least one value"],
  ["enum-missing","entities.json $.entities.job.fields.status.values: is required"],
  ["primary-key","entities.json $.entities.job.primary_key: unknown field on job"],
  ["join-entity","entities.json $.entities.job.joins.customer.entity: unknown entity"],
  ["join-local","entities.json $.entities.job.joins.customer.local: unknown field on job"],
  ["join-remote","entities.json $.entities.job.joins.customer.remote: unknown field on customer"],
  ["role-entity","roles.json $.roles.ops.entities[2]: unknown entity"],
  ["row-field","roles.json $.roles.ops.row_filters.job.field: unknown field on job"],
  ["row-entity","roles.json $.roles.ops.row_filters.missing: unknown entity"],
  ["row-attribute","roles.json $.roles.ops.row_filters.job.equals: unknown user attribute"],
  ["row-filter-extra","roles.json $.roles.ops.row_filters.job.op: unknown key"],
  ["hidden-field","roles.json $.roles.finance.hidden_fields.customer[0]: unknown field on customer"],
  ["hidden-entity","roles.json $.roles.finance.hidden_fields.missing: unknown entity"],
  ["unmask-field","roles.json $.roles.admin.unmask[0]: unknown field on customer"],
  ["unmask-unmasked","roles.json $.roles.admin.unmask[0]: field has no mask"],
  ["user-role","roles.json $.users[\"admin@fieldops.example\"].role: unknown role"],
  ["default-role","roles.json $.default_role: unknown role"],
  ["report-role","reports.json $.reports.overdue_jobs.allowed_roles[0]: unknown role"],
  ["report-entity","reports.json $.reports.overdue_jobs.entities_touched[0]: unknown entity"],
  ["report-placeholder","reports.json $.reports.unpaid_invoices_over.sql: undeclared placeholder :extra"],
  ["unused-param","reports.json $.reports.overdue_jobs.params.unused: parameter is unused in SQL"],
  ["engine-param","reports.json $.reports.overdue_jobs.params.row_limit: reserved engine parameter"],
  ["report-extra","reports.json $.reports.overdue_jobs.params.customer_name.extra: unknown key"],
  ["max-too-high","limits.json $.max_rows: must be at most 100"],
  ["max-too-low","limits.json $.max_rows: must be positive"],
  ["default-too-high","limits.json $.default_rows: must not exceed max_rows"],
  ["timeout-mismatch","limits.json $.statement_timeout_ms: must match connection.json $.statement_timeout_ms"],
  ["limits-extra","limits.json $.rate_limit_per_user.extra: unknown key"],
] as const;

for (const [directory, expected] of failures) {
  test(`rejects invalid config: ${directory}`, () => {
    assert.throws(() => loadConfig(resolve('tests/fixtures/config-invalid', directory)), { message: expected });
  });
}

for (const scenario of ['missing', 'empty', 'valid'] as const) {
  test(`resolves env secret: ${scenario}`, () => {
    const previous = process.env.DBC_DATABASE_URI;
    const secret = randomBytes(32).toString('hex');
    try {
      if (scenario === 'missing') delete process.env.DBC_DATABASE_URI;
      else process.env.DBC_DATABASE_URI = scenario === 'empty' ? '' : `postgresql://client_reader:${secret}@localhost:5544/fieldops?sslmode=require`;
      if (scenario === 'valid') {
        const config = loadConfig();
        assert.ok(config.connection.endpoint.password === secret);
        assert.equal(config.connection.endpoint.port, 5544);
        assert.equal(config.connection.endpoint.sslmode, 'require');
        assert.equal(config.connection.endpoint.user, 'client_reader');
        assert.ok(!JSON.stringify(config).includes(secret));
      } else {
        assert.throws(() => loadConfig(), {
          message: 'connection.json $.secret_ref: environment variable DBC_DATABASE_URI is ' + scenario,
        });
      }
    } finally {
      if (previous === undefined) delete process.env.DBC_DATABASE_URI;
      else process.env.DBC_DATABASE_URI = previous;
    }
  });
}
