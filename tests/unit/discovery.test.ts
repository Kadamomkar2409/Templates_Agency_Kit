import { devEmail } from '../../src/access/dev-identity.js';
import { rolesSchema } from '../../src/config/schemas.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../../src/config/loader.js';
import { resolveAccess } from '../../src/access/resolver.js';
import { describeEntity, listEntities } from '../../src/modules/connector/discovery.js';

const config = loadConfig();
const identities = [
  ['admin', ['customer','technician','job','invoice','ticket']],
  ['finance', ['customer','invoice','job']],
  ['ops.east', ['customer','technician','job','ticket']],
  ['support', ['customer','ticket']],
] as const;

for (const [user, expected] of identities) {
  test('discovery applies entity and field policy for ' + user, () => {
    const access = resolveAccess(config, user + '@fieldops.example');
    const { entities } = listEntities(config, access);
    assert.deepEqual(entities.map(e => e.name), expected);
    const customer = describeEntity(config, access, 'customer');
    assert.deepEqual(customer.fields.map(({name,type,masked}) => ({name,type,masked})), entities[0].fields);
    assert.equal(customer.fields.some(f => f.name === 'created_at'), user !== 'support');
    assert.ok(!JSON.stringify({ entities, customer }).includes('tax_id'));
    const phone = customer.fields.find(f => f.name === 'phone');
    if (user === 'finance') assert.equal(phone, undefined);
    else assert.equal(phone?.masked, user !== 'admin');
    assert.ok(customer.allowed_filters.includes('id'));
    assert.ok(customer.allowed_sorts.includes('id'));
    assert.ok(!customer.allowed_filters.includes('phone'));
    assert.ok(!customer.allowed_sorts.includes('phone'));
    assert.deepEqual(customer.joins.map(j => j.entity),
      ['job','invoice','ticket'].filter(name => expected.some(entity => entity === name)));
    if (user === 'ops.east') {
      for (const name of expected) assert.deepEqual(access.rowFilters[name], [{field:'region_id',equals:1}]);
    }
  });
}

test('unknown and absent emails have no access even with a configured default', () => {
  for (const email of ['stranger@fieldops.example','','constructor']) {
    const access = resolveAccess({...config, roles:{...config.roles, default_role:'admin'}}, email);
    assert.deepEqual(listEntities(config, access), {entities:[]});
    assert.throws(() => describeEntity(config, access, 'customer'), {message:'Unknown or unavailable entity'});
  }
});

test('hidden and unknown entities have the same public error', () => {
  const access = resolveAccess(config, 'support@fieldops.example');
  for (const entity of ['invoice','absent','__proto__']) {
    assert.throws(() => describeEntity(config, access, entity), {message:'Unknown or unavailable entity'});
  }
});

test('a missing user attribute denies resolution', () => {
  const email = 'incomplete@fieldops.example';
  const roles = {...config.roles, users:{...config.roles.users,[email]:{role:'ops'}}};
  assert.throws(() => resolveAccess({...config, roles}, email), {message:'Required access attribute is missing'});
});

test('case variants resolve to one canonical caller and the same scope', () => {
  assert.deepEqual(resolveAccess(config, 'OPS.EAST@FIELDOPS.EXAMPLE'), resolveAccess(config, 'ops.east@fieldops.example'));
});

test('configured email keys normalize and case collisions fail before serving', () => {
  const roles = { ...config.roles, users: { 'OPS.EAST@FIELDOPS.EXAMPLE': config.roles.users['ops.east@fieldops.example'] } };
  assert.deepEqual(Object.keys(rolesSchema.parse(roles).users), ['ops.east@fieldops.example']);
  assert.throws(() => rolesSchema.parse({ ...roles, users: { ...config.roles.users, ...roles.users } }), /duplicate email/);
});

test('only email-shaped development identities reach the audit and resolver', () => {
  assert.equal(devEmail({ DBC_DEV_USER_EMAIL: 'non-email-private-value' }), '');
  assert.equal(devEmail({ DBC_DEV_USER_EMAIL: 'unknown@fieldops.example' }), 'unknown@fieldops.example');
});
