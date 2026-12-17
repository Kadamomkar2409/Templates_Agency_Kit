import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tokenizePlaceholders } from '../../src/query/sql-placeholders.js';

test('returns each binding and its exact source span, including repeated names beside casts', () => {
  const sql = "SELECT '😃', :value::integer, :other, :value";
  const tokens = tokenizePlaceholders(sql);
  assert.deepEqual(tokens.map(t => t.name), ['value', 'other', 'value']);
  assert.deepEqual(tokens.map(t => sql.slice(t.start, t.end)), [':value', ':other', ':value']);
});

test('skips PostgreSQL literals, quoted identifiers, dollar bodies and nested comments', () => {
  const sql = [
    "SELECT 'it''s :hidden', \"weird\"\":column\", E'can\\'t :bind',",
    "$tag$:hidden $other$ :inner $tag$, $$:ignore$$, bare$tag$, :first",
    "/* :hidden /* :nested */ :still_hidden */ -- :comment\r:last",
  ].join('\n');
  assert.deepEqual(tokenizePlaceholders(sql).map(t => t.name), ['first', 'last']);
});

test('rejects incomplete quoting without echoing SQL', () => {
  for (const sql of ["SELECT 'private", 'SELECT "private', 'SELECT $tag$private', '/* private']) {
    assert.throws(() => tokenizePlaceholders(sql), /^Error: unterminated (quoted text|dollar-quoted text|SQL comment)$/);
  }
});
